import { Kysely, PostgresDialect, sql, type Generated } from "kysely";
import pg from "pg";

type Database = {
  demo_events: { id: Generated<number>; city: string; price_cents: number };
};
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 }) }),
});
await sql`CREATE TEMP TABLE demo_events (id serial PRIMARY KEY, city text, price_cents int)`.execute(db);
await db.insertInto("demo_events").values([
  { city: "Bangkok", price_cents: 5000 }, { city: "Yangon", price_cents: 3000 }, { city: "Bangkok", price_cents: 9000 },
]).execute();

// Optional filters are where builders shine: no gluing of strings
function search(filter: { city?: string; maxCents?: number }) {
  let query = db.selectFrom("demo_events").select(["id", "price_cents"]).orderBy("price_cents");
  if (filter.city) query = query.where("city", "=", filter.city);
  if (filter.maxCents !== undefined) query = query.where("price_cents", "<=", filter.maxCents);
  return query;
}
const query = search({ city: "Bangkok", maxCents: 6000 });
console.log(query.compile().sql, query.compile().parameters);
console.log(await query.execute());

// @ts-expect-error: there is no column "town"
db.selectFrom("demo_events").select("town");
await db.destroy();
