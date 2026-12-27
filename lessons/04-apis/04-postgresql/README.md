---
title: "PostgreSQL from Node"
summary: "Connection pools, safe parameters, indexes you can prove, and the N+1 problem."
minutes: 35
asked: often
needs: postgres
---

# 4.4 PostgreSQL from Node

Most backend performance problems are database problems. This lesson covers the four things you need every week.

## 1. A pool, not a connection

Opening a PostgreSQL connection takes several milliseconds, and each one is a separate process on the database server. A **pool** keeps some connections open and lends them out.

```ts file=pool.ts
import pg from "pg";
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3, connectionTimeoutMillis: 200 });

// Ten queries at once share three connections: seven wait for their turn
const start = Date.now();
await Promise.all(Array.from({ length: 10 }, () => pool.query("SELECT pg_sleep(0.05)")));
console.log("connections:", pool.totalCount, "| took at least 4 rounds of 50ms:", Date.now() - start >= 200);

// Borrow and never return: the pool is empty, and everyone else gets an error
const leaked = await Promise.all([pool.connect(), pool.connect(), pool.connect()]);
await pool.query("SELECT 1").catch((e: Error) => console.log("starved:", e.message));
leaked.forEach((client) => client.release()); // always in a finally block
console.log((await pool.query("SELECT 'ok again' AS answer")).rows[0].answer);
await pool.end();
```
```text output="node pool.ts"
connections: 3 | took at least 4 rounds of 50ms: true
starved: timeout exceeded when trying to connect
ok again
```

How large? Smaller than you think: often 10 to 20 per instance. Multiply by the number of instances and stay below `max_connections` (100 by default). With many instances or serverless functions, put **PgBouncer** in between, which shares few real connections among many clients.

## 2. Parameters, never string building

```ts file=injection.ts
import pg from "pg";
const db = new pg.Client(process.env.DATABASE_URL);
await db.connect();
await db.query("CREATE TEMP TABLE users (id int, email text, role text); INSERT INTO users VALUES (1,'ada@x.dev','admin'), (2,'bob@x.dev','user')");

const input = "nobody' OR '1'='1"; // typed into a form by an attacker

const unsafe = await db.query(`SELECT * FROM users WHERE email = '${input}'`);
console.log("built from strings:", unsafe.rowCount, "rows leaked");

const safe = await db.query("SELECT * FROM users WHERE email = $1", [input]);
console.log("with a parameter:  ", safe.rowCount, "rows");
await db.end();
```
```text output="node injection.ts"
built from strings: 2 rows leaked
with a parameter:   0 rows
```

With parameters, the query and the data travel separately. The database never reads the data as SQL. Column names cannot be parameters, so for sorting choose from a fixed list in your code.

## 3. Indexes

Without an index, the database reads the entire table, like reading a book from the first page to find one word. An **index** is the sorted list at the back of the book.

```ts file=indexes.ts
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
```
```text output="node indexes.ts"

no index
  Limit [10 rows]
          ->  Seq Scan on bookings [40 rows]
                Rows Removed by Filter: 199960

index on (user_id, created_at DESC)
  Limit [10 rows]
    ->  Index Scan using bookings_user_id_created_at_idx on bookings [10 rows]
```

Read plans from the inside out. `Seq Scan` on a large table with a selective filter is the sign of a missing index. With the right index, the filter *and* the sort disappear.

Rules of thumb:

- For an index on `(a, b)`: it helps queries on `a`, and on `a` and `b`, but not on `b` alone. Like a phone book: sorted by last name, then first name.
- Order the columns: equality first, then range or sort.
- A **partial index** (`WHERE status = 'held'`) is tiny when you only search for rare rows.
- Every index makes writes slower. Remove unused ones (`pg_stat_user_indexes`).
- `WHERE lower(email) = $1` needs an index on `lower(email)`.
- On a live table, use `CREATE INDEX CONCURRENTLY`, which does not block writes.

## 4. The N+1 problem

You load 50 bookings (1 query). Then, for each, you load its event (50 queries). That is N+1, and each query pays a network round trip.

```ts file=n-plus-one.ts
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
```
```text output="node n-plus-one.ts"
one by one: 51 queries
in one batch: 2 queries { id: 2, name: 'Event 2' }
```

A `JOIN` does it in one. ORMs often hide this problem behind innocent-looking code such as `booking.event.name` in a loop, so log your queries during development.

## Interview questions

### What does an index cost?
Disk space, memory, and extra work on every insert, update and delete. So I index for the queries I really have, and check with `EXPLAIN ANALYZE`.

### Why is my index not used?
The table is small, the filter matches a large part of the rows, the column is wrapped in a function or has a different type, the leading column of a composite index is missing from the query, or statistics are old. For few distinct values, a full scan can truly be cheaper.

### What is the N+1 problem and how do you fix it?
One query for a list and one more per item. Fix it with a join, with one `WHERE id = ANY(...)` query, with eager loading in the ORM, or with DataLoader in GraphQL.

### How do you size a connection pool?
Start small, around 10, and measure waiting time. The database works on roughly as many queries at once as it has cores, so more connections only add switching. The total over all instances must stay below the database limit.

### How do parameters prevent SQL injection?
The SQL text is parsed first, with placeholders. The values are sent separately and are only ever treated as data.

## Exercises

### Design an index
Query: `SELECT * FROM orders WHERE shop_id = $1 AND status = 'open' AND created_at > $2 ORDER BY created_at`.
<details>
<summary>Show the answer</summary>

`(shop_id, status, created_at)`: the equality columns first, then the range, which also delivers the order. If open orders are rare: `(shop_id, created_at) WHERE status = 'open'`.

</details>

### Find the leak
```ts
const client = await pool.connect();
const { rows } = await client.query(sql);
client.release();
```
<details>
<summary>Show the answer</summary>

If the query throws, `release` is never called and one connection is lost. Use `try { ... } finally { client.release(); }`, or just `pool.query(sql)`, which does it for you.

</details>

## One-liners
- **Pool**: "Connections are expensive, so I keep a few and share them."
- **Injection**: "SQL and data travel separately; I never build queries from strings."
- **Index**: "Equality columns first, then range or sort, and EXPLAIN ANALYZE to prove it."
- **N+1**: "If there is a query inside a loop, there is usually a better way."

## Read more
- [Use The Index, Luke](https://use-the-index-luke.com/)
- [PostgreSQL: Using EXPLAIN](https://www.postgresql.org/docs/current/using-explain.html)
