/** Runs once before all tests: bring the test database up to date. */
export default async function setup() {
  process.env.DATABASE_URL ??= "postgres://app:app@localhost:5432/ticketrush_test";
  const { migrate } = await import("../src/db/migrate.ts");
  const { pool } = await import("../src/db/pool.ts");
  await migrate();
  await pool.end();
}
