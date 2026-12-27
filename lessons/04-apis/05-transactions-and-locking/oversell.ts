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
