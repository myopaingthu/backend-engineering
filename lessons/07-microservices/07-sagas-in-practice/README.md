---
title: "Sagas in practice: the life of an order"
summary: "A process across services without a common transaction, and the two races that hide inside it."
minutes: 35
asked: often
needs: postgres
level: advanced
---

# 7.7 Sagas in practice: the life of an order

Lesson 6.4 explained the idea of a **saga**: small transactions, one after another, with a way to undo. Here is a real one.

## OrderFlow as a state machine

```text
PENDING --> STOCK_RESERVED --> PICKING_CREATED --> READY_FOR_DELIVERY --> FULFILLED
   |               |                  |                    |
   |               +------------------+--------------------+--> CANCELLED (stock is given back)
   +--> STOCK_FAILED
```

Nobody directs this process. The stock worker reacts to `order.created`, the fulfillment worker to `stock.reserved`, the delivery worker to `picking.created`. That is **choreography**: dancers who know their part and react to each other.

| | Choreography (OrderFlow) | Orchestration |
| --- | --- | --- |
| Who knows the process | nobody completely | one coordinator |
| Add a step at the end | easy, nobody else changes | change the coordinator |
| See where an order is | needs a dashboard or tracing | ask the coordinator |
| Good for | up to about 4 steps, few branches | long processes with many branches |

OrderFlow answers the question "where is my order?" with a status column, an event timeline and a dashboard. Without these, choreography is hard to operate.

**Compensation**: `POST /orders/:id/cancel` gives the reserved stock back and marks the open tasks as failed. Notice that it does not *delete* anything. The history stays visible.

## Rule: check and change in one statement

In a saga, things happen at the same time: a customer cancels while a worker is processing. A worker that *reads* the status, decides, and *then* writes has a gap in between. Here are two races that this creates. The first loses stock forever:

```ts file=cancel-race.ts
import pg from "pg";
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 });
await pool.query(`DROP TABLE IF EXISTS sg_orders, sg_products;
  CREATE TABLE sg_orders (id int PRIMARY KEY, status text); CREATE TABLE sg_products (sku text PRIMARY KEY, reserved int)`);
const reset = () => pool.query("TRUNCATE sg_orders, sg_products; INSERT INTO sg_orders VALUES (1, 'PENDING'); INSERT INTO sg_products VALUES ('A', 0)");
const show = async (label: string) => {
  const { rows } = await pool.query("SELECT status, reserved FROM sg_orders, sg_products");
  console.log(label, rows[0], rows[0].status === "CANCELLED" && rows[0].reserved > 0 ? "<- stock is lost" : "ok");
};
const reserve = async () => { // the stock worker
  const r = await pool.query("UPDATE sg_orders SET status = 'STOCK_RESERVED' WHERE id = 1 AND status = 'PENDING'");
  if (r.rowCount === 1) await pool.query("UPDATE sg_products SET reserved = reserved + 2 WHERE sku = 'A'"); // one transaction in real code
};

// WRONG: read, decide, write
await reset();
const seen = (await pool.query("SELECT status FROM sg_orders WHERE id = 1")).rows[0].status; // PENDING: nothing to give back
await reserve(); // the worker is faster and reserves 2 in this moment
await pool.query("UPDATE sg_orders SET status = 'CANCELLED' WHERE id = 1");
if (seen !== "PENDING") await pool.query("UPDATE sg_products SET reserved = reserved - 2 WHERE sku = 'A'");
await show("read, then write:");

// RIGHT: write only if the status is still the one we decided with. Otherwise look again
async function cancel(between: () => Promise<void> = async () => {}) {
  for (;;) {
    const status = (await pool.query("SELECT status FROM sg_orders WHERE id = 1")).rows[0].status;
    await between(); between = async () => {}; // the worker comes in between, once
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      const r = await c.query("UPDATE sg_orders SET status = 'CANCELLED' WHERE id = 1 AND status = $1", [status]);
      if (r.rowCount === 0) { await c.query("ROLLBACK"); console.log("  status changed, looking again"); continue; }
      if (status !== "PENDING") await c.query("UPDATE sg_products SET reserved = reserved - 2 WHERE sku = 'A'");
      await c.query("COMMIT");
      return;
    } finally { c.release(); }
  }
}
await reset();
await cancel(reserve);
await show("compare and set: ");
await pool.query("DROP TABLE sg_orders, sg_products");
await pool.end();
```
```text output="node cancel-race.ts"
read, then write: { status: 'CANCELLED', reserved: 2 } <- stock is lost
  status changed, looking again
compare and set:  { status: 'CANCELLED', reserved: 0 } ok
```

This is called **compare and set**. `SELECT ... FOR UPDATE` at the beginning of both transactions is an equally good solution: then one simply waits for the other.

The second race sells the same item twice, as soon as two workers handle *different orders* for the *same product*:

```ts file=stock-race.ts
import { setTimeout as sleep } from "node:timers/promises";
import pg from "pg";
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 });
await pool.query("DROP TABLE IF EXISTS st_products; CREATE TABLE st_products (sku text PRIMARY KEY, available int, reserved int)");

async function test(label: string, reserve: (c: pg.PoolClient, qty: number) => Promise<boolean>) {
  await pool.query("TRUNCATE st_products; INSERT INTO st_products VALUES ('A', 5, 0)");
  const results = await Promise.all([4, 4].map(async (qty) => { // two orders for 4, only 5 on the shelf
    const c = await pool.connect();
    try { await c.query("BEGIN"); const ok = await reserve(c, qty); await c.query("COMMIT"); return ok; } finally { c.release(); }
  }));
  const { rows } = await pool.query("SELECT available, reserved FROM st_products");
  console.log(label, rows[0], results.filter(Boolean).length, "order(s) accepted", rows[0].reserved > rows[0].available ? "<- oversold" : "");
}
await test("read, then increment:", async (c, qty) => {
  const { rows } = await c.query("SELECT * FROM st_products WHERE sku = 'A'");
  if (rows[0].available - rows[0].reserved < qty) return false;
  await sleep(20); // the other worker reads now, too
  await c.query("UPDATE st_products SET reserved = reserved + $1 WHERE sku = 'A'", [qty]);
  return true;
});
await test("conditional update:  ", async (c, qty) =>
  (await c.query("UPDATE st_products SET reserved = reserved + $1 WHERE sku = 'A' AND available - reserved >= $1", [qty])).rowCount === 1);
await pool.query("DROP TABLE st_products");
await pool.end();
```
```text output="node stock-race.ts"
read, then increment: { available: 5, reserved: 8 } 2 order(s) accepted <- oversold
conditional update:   { available: 5, reserved: 4 } 1 order(s) accepted
```

A lock per *order* does not help here, because the orders are different. The conflict is about the *product*. With a single partition the race cannot happen, since orders come one after another. It appears on the day you add partitions and a second worker, which is typical: scaling makes hidden races visible.

If an order has several products, update them in a fixed order (sorted by SKU), or two orders can lock each other (deadlock, lesson 4.5).

## Waiting forever

What if an event never comes? A saga needs a **timeout**. OrderFlow counts orders that stay in the same state for more than 60 seconds as "stalled" and shows them ([code](https://github.com/myopaingthu/OrderFlow-Integration-Hub/blob/master/apps/api-service/src/pipeline/pipeline.service.ts)). The next step would be a job that repairs or cancels them automatically.

## Interview questions

### Explain a saga with an example.
An order: reserve stock, create a picking task, assign delivery. Each step is a local transaction that publishes an event for the next one. If the customer cancels, compensating actions release the stock and close open tasks.

### Choreography or orchestration?
Choreography for short processes with independent teams. Orchestration when there are many steps, branches or timeouts, because one place then shows the entire process. Tools: Temporal, AWS Step Functions, or my own table of states.

### How do you prevent two steps from interfering?
Each change of state is conditional: `UPDATE ... WHERE status = expected`. If no row changes, somebody else was faster, and I read again and decide again.

### Isolation is missing in sagas. What does that mean?
Others can see intermediate states, for example an order that will be cancelled in a second. I make these states visible on purpose (`PENDING`), and I check conditions again at the moment of the change.

### What if a compensation fails?
It must be idempotent and is repeated until it works. If that is not possible, it goes to a person, through a dead-letter queue with an alert.

## Exercises

### Add payment
Insert "charge the card" into the flow of OrderFlow. Where, and what are the compensations?
<details>
<summary>Show the answer</summary>

After `stock.reserved`, before picking: nobody packs unpaid goods. A payment worker consumes `stock.reserved` and publishes `payment.completed` or `payment.failed`. The fulfillment worker now reacts to `payment.completed`. On `payment.failed`, the stock worker releases the reservation, and the order becomes `PAYMENT_FAILED`. Cancelling after payment triggers a refund with an idempotency key.

</details>

## One-liners
- **Saga**: "A chain of local transactions, with an undo for each."
- **Compare and set**: "Change the state only if it is still what I decided with."
- **Races**: "Scaling out makes hidden races visible."
- **Timeout**: "Each waiting state needs an answer to: what if nothing comes?"

## Read more
- [microservices.io: Saga](https://microservices.io/patterns/data/saga.html)
