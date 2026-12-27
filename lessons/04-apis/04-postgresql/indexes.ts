import pg from "pg";
const db = new pg.Client(process.env.DATABASE_URL);
await db.connect();
await db.query(`
  CREATE TEMP TABLE bookings (id serial PRIMARY KEY, user_id int, status text, created_at timestamptz);
  INSERT INTO bookings (user_id, status, created_at)
    SELECT n % 5000, CASE WHEN n % 100 = 0 THEN 'held' ELSE 'confirmed' END, now() - n * interval '1 minute'
    FROM generate_series(1, 200000) n;
  ANALYZE bookings;`);

const explain = async (label: string) => {
  const { rows } = await db.query(`EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)
    SELECT * FROM bookings WHERE user_id = 42 ORDER BY created_at DESC LIMIT 10`);
  console.log(`\n${label}`);
  for (const line of rows.map((r) => r["QUERY PLAN"] as string)) {
    if (/Scan|Sort {2}|Limit|Removed/.test(line)) console.log("  " + line.replace(/\(actual.*rows=(\d+).*\)/, "[$1 rows]"));
  }
};
await db.query("SET max_parallel_workers_per_gather = 0");
await explain("no index");
await db.query("CREATE INDEX ON bookings (user_id, created_at DESC)");
await explain("index on (user_id, created_at DESC)");
await db.end();
