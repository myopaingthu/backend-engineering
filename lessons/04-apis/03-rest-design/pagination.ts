import pg from "pg";

const db = new pg.Client(process.env.DATABASE_URL);
await db.connect();
await db.query(`
  CREATE TEMP TABLE events (id int PRIMARY KEY, starts_at timestamptz(3) NOT NULL);
  INSERT INTO events SELECT n, '2027-01-01'::timestamptz + (n / 3) * interval '1 hour' FROM generate_series(1, 200000) n;
  CREATE INDEX ON events (starts_at, id);
  ANALYZE events;`);

// How many rows did the database touch to find page 5,001?
const rowsRead = async (sql: string, args: unknown[]) => {
  const { rows } = await db.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${sql}`, args);
  const scan = rows[0]["QUERY PLAN"][0].Plan.Plans[0];
  return scan["Actual Rows"] as number;
};
console.log("offset reads", await rowsRead("SELECT * FROM events ORDER BY starts_at, id LIMIT 20 OFFSET 100000", []), "rows");

const last = (await db.query("SELECT * FROM events ORDER BY starts_at, id LIMIT 1 OFFSET 99999")).rows[0];
console.log("cursor reads", await rowsRead(
  "SELECT * FROM events WHERE (starts_at, id) > ($1, $2) ORDER BY starts_at, id LIMIT 20", [last.starts_at, last.id]), "rows");
await db.end();
