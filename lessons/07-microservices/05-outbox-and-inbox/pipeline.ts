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
