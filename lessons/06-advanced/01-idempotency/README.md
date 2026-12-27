---
title: "Idempotency: safe to do twice"
summary: "Networks fail in the worst moment. Make sure a repeated request does not charge the customer again."
minutes: 30
asked: often
needs: postgres
---

# 6.1 Idempotency: safe to do twice

You press "Pay". The train enters a tunnel. Your phone shows an error. Did the payment go through? Nobody knows. There are three possibilities, and the client **cannot tell them apart**:

1. the request never arrived
2. the server failed in the middle
3. everything worked, and only the *answer* was lost

So the client tries again. If the server simply repeats the work, case 3 charges twice.

An operation is **idempotent** if doing it twice has the same effect as doing it once. A lift button is idempotent: press it five times, one lift comes.

| Already idempotent | Not idempotent |
| --- | --- |
| `SET status = 'paid'` | `balance = balance - 10` |
| `DELETE ... WHERE id = 7` | `INSERT INTO orders ...` |
| `PUT /users/7` | `POST /orders` |

## Idempotency keys

The client creates a random key **once per intention** and sends it with each attempt:

```text
POST /v1/bookings
Idempotency-Key: 5f3c9a0e-...
```

The server remembers the key and its answer. If the key comes again, it returns the saved answer and does nothing else.

```ts file=idempotency.ts
import { createHash, randomUUID } from "node:crypto";
import pg from "pg";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
await pool.query(`
  DROP TABLE IF EXISTS demo_keys, demo_orders;
  CREATE TABLE demo_orders (id serial PRIMARY KEY, item text);
  CREATE TABLE demo_keys (key text PRIMARY KEY, request_hash text, response jsonb)`);

async function createOrder(key: string, body: { item: string }) {
  const hash = createHash("sha256").update(JSON.stringify(body)).digest("hex");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // The primary key decides who is first. A second request WAITS here until the first commits
    const claimed = await client.query("INSERT INTO demo_keys (key, request_hash) VALUES ($1, $2) ON CONFLICT DO NOTHING", [key, hash]);
    if (claimed.rowCount === 0) {
      const { rows } = await client.query("SELECT * FROM demo_keys WHERE key = $1", [key]);
      await client.query("COMMIT");
      return rows[0].request_hash === hash ? { ...rows[0].response, replayed: true } : { error: "422 key used for something else" };
    }
    const { rows } = await client.query("INSERT INTO demo_orders (item) VALUES ($1) RETURNING id, item", [body.item]);
    await client.query("UPDATE demo_keys SET response = $2 WHERE key = $1", [key, rows[0]]);
    await client.query("COMMIT"); // key, order and answer are saved together, or not at all
    return rows[0];
  } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
}

const key = randomUUID();
console.log(await Promise.all([1, 2, 3].map(() => createOrder(key, { item: "ticket" })))); // a nervous triple click
console.log(await createOrder(key, { item: "something else" }));
console.log("orders in the database:", (await pool.query("SELECT count(*)::int AS n FROM demo_orders")).rows[0].n);
await pool.query("DROP TABLE demo_keys, demo_orders");
await pool.end();
```
```text output="node idempotency.ts"
[
  { id: 1, item: 'ticket' },
  { id: 1, item: 'ticket', replayed: true },
  { id: 1, item: 'ticket', replayed: true }
]
{ error: '422 key used for something else' }
orders in the database: 1
```

The details that matter:

- **Same transaction.** Key and order are saved together. If the order fails, the key disappears as well, and a retry can succeed.
- **Two at the same time** are handled by the unique constraint, not by "SELECT first".
- **Compare the request.** The same key with other content is a client bug: 422.
- **Scope keys per user**, so that nobody can read another person's saved answer.
- **Delete old keys** after a day or more.

## Exactly once does not exist, but the effect does

You will hear "exactly-once delivery". Over a network it is impossible: a lost confirmation always leaves a doubt. What you can build:

> **at-least-once delivery + idempotent processing = effectively once**

## Consumers and external calls

- **Job or message handlers**: store the message id in a `processed_messages` table, in the same transaction as the effect.
- **State machines**: `UPDATE ... SET status = 'confirmed' WHERE id = $1 AND status = 'paying'`. The second time, it changes 0 rows.
- **Calls to a payment provider**: send *their* idempotency key, based on your booking id. If your process dies after the charge and tries again, the provider returns the first result.

## In TicketRush
[`createBooking`](../../../app/src/modules/bookings/service.ts) uses exactly this pattern, and `payBooking` passes `booking-<id>` to the provider. In the [rush script](../../../app/scripts/rush.ts), 1 in 5 buyers double-clicks.

## Interview questions

### What is idempotency, and why does it matter?
Repeating an operation has no further effect. It matters because after a timeout, a client cannot know if the work was done, so retries are normal. Without idempotency, they create duplicates.

### How do you implement idempotency keys?
The client sends a unique key per intention. In the same transaction as the work, I insert the key into a table with a unique constraint, and store the response. If it exists, I return the stored response. I compare a hash of the request, and expire keys after some time.

### Two requests with the same key arrive at the same moment. What happens?
Both try to insert the key. The unique index lets one through, and the other waits for its transaction. If the first commits, the second reads the stored answer. If it rolls back, the second does the work. Some APIs answer 409 "in progress" instead of waiting.

### Is exactly-once delivery possible?
Not across a network in general. I use at-least-once delivery and idempotent consumers, which gives the *effect* of exactly once.

### Which HTTP methods are idempotent?
GET, HEAD, PUT, DELETE and OPTIONS by definition. POST is not, and PATCH depends on its content.

## Exercises

### Where should the key be created?
A colleague creates the key inside the `retry()` function, for each attempt. What happens?
<details>
<summary>Show the answer</summary>

Each attempt has a different key, so the server sees different requests and the protection is useless. Create it once, when the user presses the button, and reuse it for all attempts.

</details>

### Loyalty points
A consumer adds 10 points for each `booking.confirmed` event. Make it idempotent.
<details>
<summary>Show the answer</summary>

Do not only increase a number. Insert into `point_entries (booking_id UNIQUE, user_id, points)` with `ON CONFLICT DO NOTHING`, and calculate the total as a sum (or update it only when a row was inserted, in the same transaction).

</details>

## One-liners
- **Why**: "After a timeout, the client cannot know, so it must be safe to ask again."
- **Key**: "One key per intention, saved in the same transaction as the work."
- **Exactly once**: "At-least-once delivery plus idempotent processing."

## Read more
- [Stripe: Idempotent requests](https://docs.stripe.com/api/idempotent_requests)
