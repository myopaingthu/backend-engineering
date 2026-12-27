---
title: "Outbox, events and sagas"
summary: "Save data and send a message without losing either, and undo work across services."
minutes: 35
asked: often
needs: postgres
level: advanced
---

# 6.4 Outbox, events and sagas

After a booking, you must do two things: save it in PostgreSQL, and tell the others through a queue. Two systems, two writes. What if the process dies in between?

```js
await db.insertBooking(booking);
// <- crash here: booking saved, but no email and no expiry job. Ever
await queue.add("booking.held", booking);
```

Changing the order does not help: then the message can exist without the booking. This is the **dual write problem**. A transaction covers only one database.

## The transactional outbox

The idea is simple: write the message into a **table in the same database**, in the **same transaction**. A separate process (the **relay**) reads the table and forwards the messages.

```text
one transaction:   INSERT booking  +  INSERT outbox row        both or none
relay (a loop):    read unpublished rows -> queue -> mark as published
```

Like a letter that you put into the "outgoing mail" tray on your desk. Someone comes by regularly and takes it to the post. If they are sick today, the letter is still there tomorrow.

```ts file=outbox.ts
import pg from "pg";
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
await pool.query(`DROP TABLE IF EXISTS demo_booking, demo_outbox;
  CREATE TABLE demo_booking (id serial PRIMARY KEY, name text);
  CREATE TABLE demo_outbox (id bigserial PRIMARY KEY, type text, payload jsonb, published_at timestamptz)`);

async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try { await c.query("BEGIN"); const r = await fn(c); await c.query("COMMIT"); return r; }
  catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
}
const book = (name: string, crash = false) => tx(async (c) => {
  const { rows } = await c.query("INSERT INTO demo_booking (name) VALUES ($1) RETURNING id", [name]);
  await c.query("INSERT INTO demo_outbox (type, payload) VALUES ('booking.held', $1)", [{ id: rows[0].id, name }]);
  if (crash) throw new Error("crash before commit");
});

const sent: string[] = []; // stands for the queue
const relay = () => tx(async (c) => {
  const { rows } = await c.query(`SELECT id, payload FROM demo_outbox WHERE published_at IS NULL
                                  ORDER BY id LIMIT 10 FOR UPDATE SKIP LOCKED`); // many relays can run
  for (const row of rows) sent.push(row.payload.name);
  await c.query("UPDATE demo_outbox SET published_at = now() WHERE id = ANY($1)", [rows.map((r) => r.id)]);
});

await book("ada");
await book("bob", true).catch(() => {}); // neither booking nor message is left behind
await book("eve");
await Promise.all([relay(), relay()]); // two relays at the same time
console.log("sent:", sent.sort(), "| bookings:", (await pool.query("SELECT name FROM demo_booking ORDER BY id")).rows.map((r) => r.name));
await pool.query("DROP TABLE demo_booking, demo_outbox");
await pool.end();
```
```text output="node outbox.ts"
sent: [ 'ada', 'eve' ] | bookings: [ 'ada', 'eve' ]
```

The relay may crash after sending and before marking. Then the message is sent again. So: **at least once**, and consumers must be idempotent (lesson 6.1).

At high volume, **change data capture** (for example Debezium) reads the database's own log instead of polling a table.

## Event-driven architecture

With events, the booking service does not know who listens. It says "a booking was confirmed". Email, statistics and loyalty points each react.

| | Command | Event |
| --- | --- | --- |
| Sentence | "Send this email" | "A booking was confirmed" |
| Tense | imperative | past |
| Receiver | exactly one | zero, one or many |
| Sender knows receiver | yes | no |

Benefit: new features without changing the sender. Price: nobody sees the entire flow in one file any more, and data in other services is a moment behind (**eventual consistency**).

## Sagas: transactions across services

A trip needs a flight, a hotel and a payment, in three services with three databases. There is no common `ROLLBACK`. A **saga** is a chain of local transactions, and each step has a **compensation** that undoes it.

```ts file=saga.ts
type Step = { name: string; run: () => Promise<void>; undo: () => Promise<void> };

async function runSaga(steps: Step[]): Promise<string> {
  const done: Step[] = [];
  for (const step of steps) {
    try {
      await step.run();
      done.push(step);
      console.log("done:  ", step.name);
    } catch (error) {
      console.log("FAILED:", step.name, "-", (error as Error).message);
      for (const s of done.reverse()) { await s.undo(); console.log("undone:", s.name); }
      return "cancelled";
    }
  }
  return "completed";
}
const ok = async () => {};
console.log(await runSaga([
  { name: "reserve flight", run: ok, undo: ok },
  { name: "reserve hotel", run: ok, undo: ok },
  { name: "charge card", run: async () => { throw new Error("declined"); }, undo: ok },
]));
```
```text output="node saga.ts"
done:   reserve flight
done:   reserve hotel
FAILED: charge card - declined
undone: reserve hotel
undone: reserve flight
cancelled
```

In production, the progress must be **stored** after each step, so that it continues after a crash. That is what engines such as **Temporal** do.

- **Orchestration**: one coordinator calls each step, as above. Easy to follow.
- **Choreography**: each service reacts to the events of the others. No coordinator, but hard to follow with more than 3 or 4 steps.

A compensation is not a real rollback. A sent email cannot be unsent, only followed by an apology. So put steps that cannot be undone **last**.

**Two-phase commit** (2PC) would be a real distributed transaction. It is rarely used between services, because all are blocked if one is slow or the coordinator fails.

Part 7 continues here: lesson 7.5 connects an outbox to Kafka and a second service, and lesson 7.7 follows a real saga.

## In TicketRush
[`recordEvent` and `relayOutbox`](../../../app/src/lib/outbox.ts) are the full pattern. The booking itself is a small saga: hold, pay, confirm, with "expire" as its compensation.

## Interview questions

### What is the dual write problem?
Writing to two systems, such as a database and a queue, without a common transaction. A crash in between leaves them inconsistent. The outbox pattern solves it.

### How does the outbox pattern work?
In the same transaction as the business change, I insert the event into an outbox table. A relay reads unpublished rows with `FOR UPDATE SKIP LOCKED`, publishes them, and marks them. Delivery is at least once, so consumers remove duplicates.

### What is a saga?
A business process across services as a chain of local transactions, with a compensating action for each step. If a step fails, the finished ones are compensated in reverse order.

### Orchestration or choreography?
Orchestration has a central coordinator: clear flow, easier to monitor, and one more component. Choreography uses events only: loosely coupled, but the overall flow is hard to see. For complicated processes, I choose orchestration.

### What does eventual consistency mean for the user interface?
Right after an action, another page may show old data. I update the screen from the response of the write, show states such as "processing", and avoid promising what is not confirmed.

## Exercises

### Order the steps
An online shop: send confirmation email, charge card, reserve stock, create shipment. What order, and what are the compensations?
<details>
<summary>Show the answer</summary>

1. Reserve stock (release it). 2. Charge the card (refund). 3. Create the shipment (cancel it). 4. Send the email, last, because it cannot be undone.

</details>

## One-liners
- **Dual write**: "Two systems, no common transaction: sooner or later they disagree."
- **Outbox**: "Save the message with the data, send it afterwards."
- **Saga**: "Local transactions with compensations instead of one big rollback."
- **Order**: "Steps that cannot be undone go last."

## Read more
- [microservices.io: Transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html)
