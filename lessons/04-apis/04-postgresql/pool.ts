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
