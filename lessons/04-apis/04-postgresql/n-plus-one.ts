import pg from "pg";
const db = new pg.Client(process.env.DATABASE_URL);
await db.connect();
await db.query(`CREATE TEMP TABLE events AS SELECT n AS id, 'Event ' || n AS name FROM generate_series(1, 100) n;
  CREATE TEMP TABLE bookings AS SELECT n AS id, n * 2 AS event_id FROM generate_series(1, 50) n;`);
let queries = 0;
const q = (sql: string, args: unknown[] = []) => { queries++; return db.query(sql, args); };

const bookings = (await q("SELECT * FROM bookings")).rows;
for (const b of bookings) b.event = (await q("SELECT * FROM events WHERE id = $1", [b.event_id])).rows[0];
console.log("one by one:", queries, "queries");

queries = 0;
const list = (await q("SELECT * FROM bookings")).rows;
const events = (await q("SELECT * FROM events WHERE id = ANY($1)", [list.map((b) => b.event_id)])).rows;
const byId = new Map(events.map((e) => [e.id, e]));
for (const b of list) b.event = byId.get(b.event_id);
console.log("in one batch:", queries, "queries", list[0].event);
await db.end();
