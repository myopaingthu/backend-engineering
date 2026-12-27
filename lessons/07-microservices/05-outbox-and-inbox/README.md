---
title: "Outbox and inbox: a reliable pipeline"
summary: "Database, Kafka and a second service, with a crash in the worst place and still a correct result."
minutes: 40
asked: often
needs: postgres,kafka
level: advanced
---

# 7.5 Outbox and inbox: a reliable pipeline

Lesson 6.4 introduced the **outbox**: save the event in the same transaction as the data, and send it afterwards. That protects the *sender*. The receiver needs the mirror image, the **inbox**: remember which events were already processed, in the same transaction as the effect.

```text
service A                                                     service B
[ order + outbox row ]  --relay-->  Kafka  --deliver-->  [ inbox row + stock change ]
   one transaction                                           one transaction

never lost                    may be sent twice               counted once
```

Together they give what people call "exactly once", with simple tools.

## The complete path, with a crash

This program does what OrderFlow does with `order.created`. The relay "crashes" after sending and before writing down that it has sent. So the event goes out twice.

```ts file=pipeline.ts
import { randomUUID } from "node:crypto";
import pg from "pg";
import { freshTopic, kafka, until } from "../02-kafka-hands-on/kafka.ts";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
await pool.query(`
  DROP TABLE IF EXISTS of_orders, of_outbox, of_inbox, of_products;
  CREATE TABLE of_orders   (id text PRIMARY KEY, sku text, qty int);
  CREATE TABLE of_outbox   (id bigserial PRIMARY KEY, key text, event jsonb, published_at timestamptz);
  CREATE TABLE of_inbox    (consumer text, event_id text, PRIMARY KEY (consumer, event_id));
  CREATE TABLE of_products (sku text PRIMARY KEY, available int, reserved int DEFAULT 0);
  INSERT INTO of_products VALUES ('TICKET', 10)`);
async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try { await c.query("BEGIN"); const r = await fn(c); await c.query("COMMIT"); return r; }
  catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
}

// ---- service A: the order and its event are saved together
const createOrder = (id: string, qty: number) => tx(async (c) => {
  await c.query("INSERT INTO of_orders VALUES ($1, 'TICKET', $2)", [id, qty]);
  await c.query("INSERT INTO of_outbox (key, event) VALUES ($1, $2)",
    [id, { eventId: randomUUID(), eventType: "order.created", payload: { orderId: id, sku: "TICKET", qty } }]);
});

// ---- the relay: database -> Kafka
const topic = await freshTopic("order.created", 1);
const producer = kafka.producer({ kafkaJS: { idempotent: true } });
await producer.connect();
const relay = (crash = false) => tx(async (c) => {
  const { rows } = await c.query("SELECT * FROM of_outbox WHERE published_at IS NULL ORDER BY id LIMIT 100 FOR UPDATE SKIP LOCKED");
  if (rows.length === 0) return;
  await producer.send({ topic, messages: rows.map((r) => ({ key: r.key, value: JSON.stringify(r.event) })) });
  if (crash) throw new Error("crash after sending, before marking");
  await c.query("UPDATE of_outbox SET published_at = now() WHERE id = ANY($1)", [rows.map((r) => r.id)]);
});

// ---- service B: inbox row and effect are saved together
let delivered = 0, duplicates = 0;
const consumer = kafka.consumer({ kafkaJS: { groupId: `stock-${topic}`, fromBeginning: true } });
await consumer.connect();
await consumer.subscribe({ topic });
await consumer.run({
  eachMessage: async ({ message }) => {
    const event = JSON.parse(String(message.value));
    await tx(async (c) => {
      const first = await c.query("INSERT INTO of_inbox VALUES ('stock', $1) ON CONFLICT DO NOTHING", [event.eventId]);
      if (first.rowCount === 0) { duplicates++; return; }
      await c.query("UPDATE of_products SET reserved = reserved + $2 WHERE sku = $1 AND available - reserved >= $2",
        [event.payload.sku, event.payload.qty]);
    });
    delivered++;
  },
});

await createOrder("order-1", 2);
await createOrder("order-2", 3);
await relay(true).catch((e: Error) => console.log("relay:", e.message));
await relay(); // the next round sends the same events again
await until(() => delivered === 4);
console.log({ delivered, duplicates });
console.log("reserved:", (await pool.query("SELECT reserved FROM of_products")).rows[0].reserved, "(2 + 3, counted once)");

await consumer.disconnect(); await producer.disconnect();
await pool.query("DROP TABLE of_orders, of_outbox, of_inbox, of_products");
await pool.end();
```
```text output="node pipeline.ts"
relay: crash after sending, before marking
{ delivered: 4, duplicates: 2 }
reserved: 5 (2 + 3, counted once)
```

## The same in OrderFlow

| Step | Code |
| --- | --- |
| order + event in one transaction | [`orders.service.ts`](https://github.com/myopaingthu/OrderFlow-Integration-Hub/blob/master/apps/api-service/src/orders/orders.service.ts), `createOrder` |
| relay, every 5 seconds, 20 rows | [`outbox-publisher.service.ts`](https://github.com/myopaingthu/OrderFlow-Integration-Hub/blob/master/apps/outbox-publisher/src/outbox-publisher.service.ts) |
| inbox (`processed_messages`) + effect + next event | [`stock-worker.service.ts`](https://github.com/myopaingthu/OrderFlow-Integration-Hub/blob/master/apps/stock-worker/src/stock-worker.service.ts) |
| unique key `(consumer_name, message_id)` | [`schema.prisma`](https://github.com/myopaingthu/OrderFlow-Integration-Hub/blob/master/prisma/schema.prisma) |

Notice that the stock worker does three things in one transaction: inbox row, stock change, and *its own* outbox row for `stock.reserved`. Each service in the chain repeats this pattern. That is how the chain can be long and still reliable.

## Polling or change data capture?

| | Polling relay | CDC (Debezium) |
| --- | --- | --- |
| How | read the table every second | read the database's own log |
| Delay | the interval | milliseconds |
| Load on the database | a small query, all the time | nearly none |
| You operate | your code | Kafka Connect and Debezium |
| Choose | the default | high volume, or many tables |

Tuning a polling relay: a shorter interval, and if a full batch was found, ask again immediately. With 20 rows every 5 seconds, the limit is 4 events per second.

## Details that matter

- **The broker is down.** That is not the fault of a message. The relay should wait and try *forever*, with growing pauses and an alert on the age of the oldest row. A limit of attempts is right only for messages that are broken themselves.
- **Several relays.** `FOR UPDATE SKIP LOCKED` prevents double work, but two relays can publish out of order. If order matters, run one active relay, or divide by key.
- **Cleaning.** Delete published rows after some days. The inbox must live longer than messages can be repeated, so longer than the retention of the topic if you replay.

## Interview questions

### How do you publish an event reliably after a database change?
With the transactional outbox. The event is stored in the same transaction, and a relay publishes it. If the broker is down, events wait in the table.

### Why not send to Kafka inside the database transaction?
If the commit fails after sending, others react to something that never happened. If sending is slow, the transaction holds locks. Kafka and PostgreSQL do not share a transaction.

### What is the inbox pattern?
The consumer saves the event id in a table with a unique key, in the same transaction as its business change. A repeated event finds its id there and is skipped.

### Why must the inbox row be in the same transaction?
Saved before, a crash would lose the work, because the event looks processed. Saved after, a crash would repeat it.

### Polling or CDC for the outbox?
Polling is simple and enough for most systems. CDC with Debezium has less delay and load, and costs an additional platform to operate.

## Exercises

### Make it faster
OrderFlow's order passes three workers, each followed by a relay that runs every 5 seconds. How long does an order take in the worst case, and on average? Improve it.
<details>
<summary>Show the answer</summary>

There are three relays before the delivery worker has its message (`order.created`, `stock.reserved`, `picking.created`): up to 15 seconds, on average about 7.5. Poll every 200 to 500 ms, loop immediately while the batch is full, or wake the relay with PostgreSQL `NOTIFY` after each commit and keep slow polling as a safety net.

</details>

## One-liners
- **Outbox**: "The event is saved with the data, so it cannot be forgotten."
- **Inbox**: "The event id is saved with the effect, so it cannot count twice."
- **Together**: "Outbox plus inbox is effectively once."
- **Broker down**: "Wait and retry forever; do not mark good events as failed."

## Read more
- [Debezium: Outbox event router](https://debezium.io/documentation/reference/stable/transformations/outbox-event-router.html)
