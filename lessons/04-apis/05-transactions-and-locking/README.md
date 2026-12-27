---
title: "Transactions, isolation and race conditions"
summary: "How two buyers can both get the last ticket, and four ways to stop it."
minutes: 35
asked: often
needs: postgres
---

# 4.5 Transactions, isolation and race conditions

A **transaction** groups several changes into one: all happen, or none. The classic example is a bank transfer. Taking money from A and giving it to B must never happen halfway.

The promise has a name, **ACID**:

- **Atomicity**: all or nothing
- **Consistency**: the rules (constraints) hold before and after
- **Isolation**: transactions running at the same time do not disturb each other (how much is configurable)
- **Durability**: after `COMMIT`, a power failure cannot undo it

## The race condition

Two buyers want the last ticket. Both requests read "1 left", both decide "ok", both write. One ticket is sold twice. Look at this code closely, because it appears in real systems every day:

```ts file=oversell.ts
import pg from "pg";
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
await pool.query("DROP TABLE IF EXISTS stock_demo; CREATE TABLE stock_demo (id int PRIMARY KEY, left_over int, version int DEFAULT 0)");
const reset = () => pool.query("INSERT INTO stock_demo VALUES (1, 5) ON CONFLICT (id) DO UPDATE SET left_over = 5, version = 0");

async function test(name: string, buy: () => Promise<boolean>) {
  await reset();
  const sold = (await Promise.all(Array.from({ length: 30 }, buy))).filter(Boolean).length;
  console.log(name.padEnd(28), sold > 5 ? "OVERSOLD" : `sold ${sold} of 5`);
}
async function inTransaction<T>(fn: (c: pg.PoolClient) => Promise<T>, begin = "BEGIN"): Promise<T> {
  const c = await pool.connect();
  try { await c.query(begin); const r = await fn(c); await c.query("COMMIT"); return r; }
  catch (e) { await c.query("ROLLBACK"); throw e; }
  finally { c.release(); }
}

// WRONG: read, decide, write. A transaction alone does not help!
await test("read then write", () => inTransaction(async (c) => {
  const { rows } = await c.query("SELECT left_over FROM stock_demo WHERE id = 1");
  if (rows[0].left_over < 1) return false;
  await c.query("SELECT pg_sleep(0.01)"); // the gap: 10 ms of "thinking". Without it, the bug is only rarer
  await c.query("UPDATE stock_demo SET left_over = left_over - 1 WHERE id = 1");
  return true;
}));

// 1. Atomic update: decide and write in one statement
await test("1 atomic update", async () => {
  const r = await pool.query("UPDATE stock_demo SET left_over = left_over - 1 WHERE id = 1 AND left_over >= 1");
  return r.rowCount === 1;
});

// 2. Pessimistic lock: the others wait until I finish
await test("2 SELECT ... FOR UPDATE", () => inTransaction(async (c) => {
  const { rows } = await c.query("SELECT left_over FROM stock_demo WHERE id = 1 FOR UPDATE");
  if (rows[0].left_over < 1) return false;
  await c.query("UPDATE stock_demo SET left_over = left_over - 1 WHERE id = 1");
  return true;
}));

// 3. Optimistic lock: write only if nobody changed the row, otherwise try again
await test("3 version column + retry", async () => {
  for (;;) {
    const { rows } = await pool.query("SELECT left_over, version FROM stock_demo WHERE id = 1");
    if (rows[0].left_over < 1) return false;
    const r = await pool.query("UPDATE stock_demo SET left_over = left_over - 1, version = version + 1 WHERE id = 1 AND version = $1", [rows[0].version]);
    if (r.rowCount === 1) return true;
  }
});

// 4. SERIALIZABLE: the database detects the conflict and cancels one of them
await test("4 SERIALIZABLE + retry", async () => {
  for (;;) {
    try {
      return await inTransaction(async (c) => {
        const { rows } = await c.query("SELECT left_over FROM stock_demo WHERE id = 1");
        if (rows[0].left_over < 1) return false;
        await c.query("UPDATE stock_demo SET left_over = left_over - 1 WHERE id = 1");
        return true;
      }, "BEGIN ISOLATION LEVEL SERIALIZABLE");
    } catch (e) { if ((e as { code?: string }).code !== "40001") throw e; } // serialization failure: retry
  }
});
await pool.query("DROP TABLE stock_demo");
await pool.end();
```
```text output="node oversell.ts"
read then write              OVERSOLD
1 atomic update              sold 5 of 5
2 SELECT ... FOR UPDATE      sold 5 of 5
3 version column + retry     sold 5 of 5
4 SERIALIZABLE + retry       sold 5 of 5
```

| Solution | Good when | Cost |
| --- | --- | --- |
| Atomic `UPDATE ... WHERE` | the rule fits into one statement | none: **first choice** |
| `FOR UPDATE` | you must read, think and then write | others wait, deadlocks possible |
| Version column | conflicts are rare, for example two people editing a form | retry code |
| `SERIALIZABLE` | complicated rules over many rows | retry code, slower under conflict |

And always add a last line of defence in the table: `CHECK (available >= 0)`. If the code has a bug, the database still refuses.

## Isolation levels

| Level | You may see | Default in |
| --- | --- | --- |
| Read committed | other people's commits between two of your statements | PostgreSQL, Oracle, SQL Server |
| Repeatable read | one fixed snapshot for the entire transaction | MySQL |
| Serializable | the result is as if transactions ran one after another | |

"Dirty reads", seeing uncommitted data, never happen in PostgreSQL.

## Deadlocks

A locks row 1 and wants row 2. B locks row 2 and wants row 1. Both wait forever. PostgreSQL notices after about a second and cancels one (error `40P01`). Prevention: **always lock rows in the same order**, for example sorted by id, and keep transactions short.

> [!WARNING]
> Never call another service inside a transaction. While you wait 3 seconds for a payment provider, you hold a connection and locks. A few such requests stop the entire system.

## SKIP LOCKED: a queue in your database

`FOR UPDATE SKIP LOCKED` means: take the next free row and ignore those that others are working on. Several workers can then share one table without waiting for each other. TicketRush's [outbox](../../../app/src/lib/outbox.ts) uses it, and so does the library pg-boss.

## In TicketRush
[`createBooking`](../../../app/src/modules/bookings/service.ts) uses solution 1. The [test](../../../app/test/bookings.test.ts) lets 60 buyers race for 10 tickets. `npm run rush` does it with 500 over HTTP.

## Interview questions

### How do you prevent overselling?
With one atomic statement: `UPDATE ... SET available = available - n WHERE id = ... AND available >= n`, and then I check the number of changed rows. A check constraint is the safety net. Reading first and writing later is a race, even inside a transaction at the default level.

### Optimistic versus pessimistic locking?
Pessimistic locks the row first, and others wait. It suits frequent conflicts. Optimistic does not lock: it checks a version when writing, and retries or reports a conflict. It suits rare conflicts and long human editing, because no lock is held.

### Explain the isolation levels.
Read committed shows data committed before each statement. Repeatable read keeps one snapshot for the transaction. Serializable guarantees a result equal to some one-after-another order, and may cancel a transaction, which I must retry.

### What is a deadlock and how do you avoid it?
Two transactions each wait for a lock held by the other. I lock in a consistent order, keep transactions short, and retry when the database cancels one.

### What must never happen inside a transaction?
Slow work that does not belong to the database: HTTP calls, sending email, waiting for a user. It holds locks and connections. I save the intention with an outbox and do the work afterwards.

## Exercises

### Coupon used once
A coupon may be used once per user. Two requests arrive together. How do you guarantee it?
<details>
<summary>Show the answer</summary>

A unique constraint on `(coupon_id, user_id)` and `INSERT ... ON CONFLICT DO NOTHING`. If `rowCount` is 0, it was already used. Checking with `SELECT` first would be a race.

</details>

### Transfer money
Write a transfer that cannot go below zero or deadlock.
<details>
<summary>Show the answer</summary>

In one transaction: lock both accounts in a fixed order with `SELECT ... WHERE id IN ($1, $2) ORDER BY id FOR UPDATE`, check the balance, run both updates, and insert a row into a ledger table. A `CHECK (balance >= 0)` protects you as well.

</details>

## One-liners
- **Race**: "Read, decide, write is a race; decide and write in one statement."
- **ACID**: "All or nothing, rules hold, no interference, survives a crash."
- **Locks**: "Pessimistic waits, optimistic retries."
- **Short**: "No network calls inside a transaction."

## Read more
- [PostgreSQL: Transaction isolation](https://www.postgresql.org/docs/current/transaction-iso.html)
