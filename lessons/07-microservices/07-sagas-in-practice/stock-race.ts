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
