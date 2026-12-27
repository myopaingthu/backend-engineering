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
