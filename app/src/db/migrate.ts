import { readdir, readFile } from "node:fs/promises";
import { pool, withTransaction } from "./pool.ts";

const dir = new URL("../../migrations/", import.meta.url);

/** Apply every .sql file that has not been applied yet, in name order, each in a transaction. */
export async function migrate(): Promise<string[]> {
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  const applied: string[] = [];
  for (const file of files) {
    await withTransaction(async (tx) => {
      // Two servers deploying at once must not both run a migration: one waits here.
      await tx.query("SELECT pg_advisory_xact_lock(727001)");
      const done = await tx.query("SELECT 1 FROM schema_migrations WHERE name = $1", [file]);
      if (done.rowCount) return;
      await tx.query(await readFile(new URL(file, dir), "utf8"));
      await tx.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
      applied.push(file);
    });
  }
  return applied;
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  const applied = await migrate();
  console.log(applied.length ? `Applied: ${applied.join(", ")}` : "Database is up to date");
  await pool.end();
}
