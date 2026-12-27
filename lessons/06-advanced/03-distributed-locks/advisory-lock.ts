import pg from "pg";
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3 });

async function nightlyJob(server: number): Promise<string> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query("SELECT pg_try_advisory_xact_lock(hashtext('nightly-report')) AS mine");
    if (!rows[0].mine) return "skipped";
    await client.query("SELECT pg_sleep(0.05)"); // the work
    return "worked";
  } finally {
    await client.query("COMMIT"); // the lock is released here
    client.release();
  }
}
console.log((await Promise.all([1, 2, 3].map(nightlyJob))).sort());
await pool.end();
