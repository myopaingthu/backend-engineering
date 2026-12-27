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
