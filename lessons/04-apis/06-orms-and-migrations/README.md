---
title: "ORMs, query builders and migrations"
summary: "Prisma, Drizzle, Kysely, TypeORM or plain SQL, and how to change a live database without downtime."
minutes: 25
asked: often
needs: postgres
---

# 4.6 ORMs, query builders and migrations

Between your code and the database you can put a thick layer, a thin layer, or none.

| Level | Tools | You write | You get |
| --- | --- | --- | --- |
| Driver | `pg`, `postgres` | SQL | full control, types by hand |
| Query builder | **Kysely**, Knex | SQL as function calls | checked columns, easy dynamic queries |
| Light ORM | **Drizzle** | SQL-like code, schema in TypeScript | types and migrations, few surprises |
| Full ORM | **Prisma**, TypeORM, MikroORM, Sequelize | objects and relations | fast development, more hidden behaviour |

An **ORM** (object-relational mapper) turns rows into objects and object changes into SQL.

## A query builder

The compiler knows your tables. A wrong column name is an error in the editor, not at 3 a.m.

```ts file=kysely.ts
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
```
```text output="node kysely.ts"
select "id", "price_cents" from "demo_events" where "city" = $1 and "price_cents" <= $2 order by "price_cents" [ 'Bangkok', 6000 ]
[ { id: 1, price_cents: 5000 } ]
```

## The same query elsewhere

```ts
// Prisma: objects and relations
await prisma.event.findMany({ where: { city: "Bangkok", priceCents: { lte: 6000 } }, include: { venue: true } });

// Drizzle: looks like SQL
await db.select().from(events).where(and(eq(events.city, "Bangkok"), lte(events.priceCents, 6000)));

// TypeORM: decorated classes, familiar from Java, common in older Nest projects
await eventRepository.find({ where: { city: "Bangkok" }, relations: { venue: true } });
```

If you know Laravel: Eloquent is an *active record* ORM (`$event->save()`). Prisma and Drizzle return plain objects, and saving is a separate call.

## How to choose

- Most operations are simple create, read, update, delete → **Prisma** or **Drizzle**.
- You like SQL and have complex queries → **Drizzle**, **Kysely** or plain SQL.
- Whatever you choose: look at the SQL it generates, and know how to run raw SQL for the 5% of queries that need it.

TicketRush uses plain `pg`, so that you see each query.

## Migrations: version control for the schema

A **migration** is a small, numbered script that changes the database. The database remembers which ones have run. Every environment gets the same changes in the same order. Never edit a migration that has already run somewhere. Write a new one.

## Changing a live database

During a deployment, old and new code run **at the same time** for a while. If you rename a column in one step, the old code breaks. The safe way is **expand and contract**:

```text
1. expand     add the new column (nullable)                      old code is not affected
2. write both new code writes old and new, reads old
3. backfill   copy existing rows in small batches
4. switch     read from the new column
5. contract   later: remove the old column
```

Also remember locks. `ALTER TABLE` waits for running queries, and *everyone else then waits behind it*. Set `SET lock_timeout = '2s'` and try again later, rather than stopping the site. Create indexes with `CONCURRENTLY`.

## In TicketRush
[`migrate.ts`](../../../app/src/db/migrate.ts) is a complete migration runner in 30 lines, with an advisory lock so two servers cannot migrate at once.

## Interview questions

### What are the pros and cons of an ORM?
Pros: speed of development, types, migrations, protection from injection. Cons: hidden queries (N+1), inefficient SQL for complex cases, one more thing to learn. I use one for ordinary operations and write SQL for reports and hot paths.

### Prisma or Drizzle?
Prisma has its own schema language, a very comfortable client and mature tools. Drizzle defines the schema in TypeScript, stays close to SQL, and is lighter. Teams that think in objects often like Prisma, and teams that think in SQL like Drizzle.

### How do you rename a column without downtime?
Expand and contract: add the new column, write to both, copy the old data in batches, switch reads, and drop the old column in a later release. Each step works with the version of the code before it.

### Where do you run migrations?
As a separate step before the new version starts, once per deployment, not from each instance at startup. If several could start it, a lock makes sure only one runs.

### How do you find slow or repeated queries from an ORM?
Turn on query logging in development, count queries per request in tests, and use `pg_stat_statements` in production to see the total time per query.

## Exercises

### Add a required column
Table `users` has 10 million rows. Add `country`, required. How?
<details>
<summary>Show the answer</summary>

Add it as nullable, deploy code that always sets it, fill old rows in batches of a few thousand, add `CHECK (country IS NOT NULL) NOT VALID`, run `VALIDATE CONSTRAINT` (which does not block writes), and then set `NOT NULL`.

</details>

## One-liners
- **ORM**: "Great for the everyday 95%, raw SQL for the rest, and always look at the queries."
- **Migrations**: "Migrations are append-only version control for the schema."
- **Zero downtime**: "Expand, backfill, switch, contract."

## Read more
- [Drizzle ORM](https://orm.drizzle.team/docs/overview)
- [Prisma documentation](https://www.prisma.io/docs)
