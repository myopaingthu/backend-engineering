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
