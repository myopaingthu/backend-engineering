import pg from "pg";
import { config } from "../config.ts";
import { logger } from "../lib/logger.ts";

export const pool = new pg.Pool({
  connectionString: config.DATABASE_URL,
  max: config.DB_POOL_MAX,
  connectionTimeoutMillis: 5_000, // fail fast when the pool is exhausted, do not queue forever
  idleTimeoutMillis: 30_000,
  statement_timeout: 10_000, // no query may run for longer than this
});
pool.on("error", (err) => logger.error({ err }, "idle database client failed"));

/** Anything that can run a query: the pool itself, or one client inside a transaction. */
export type Db = Pick<pg.Pool, "query"> | pg.PoolClient;

/** Commit if fn returns, roll back if it throws, and always give the connection back. */
export async function withTransaction<T>(fn: (tx: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
