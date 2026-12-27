---
title: "REST API design and pagination"
summary: "URLs, methods and status codes that other developers can guess, and paging that stays fast on page 10,000."
minutes: 25
asked: often
needs: postgres
---

# 4.3 REST API design and pagination

A good API is boring: a developer guesses the next endpoint correctly. REST gives simple rules. URLs name **things** (nouns), and the HTTP method says what to do with them.

| Task | Request | Success |
| --- | --- | --- |
| list | `GET /v1/events?limit=20` | 200 |
| read one | `GET /v1/events/42` | 200, or 404 |
| create | `POST /v1/events` | 201 and a `Location` header |
| replace fully | `PUT /v1/events/42` | 200 or 204 |
| change some fields | `PATCH /v1/events/42` | 200 |
| remove | `DELETE /v1/events/42` | 204 |
| an action | `POST /v1/bookings/7/pay` | 200, or 202 if it runs later |

Conventions: plural nouns, at most one level of nesting (`/events/42/bookings`), one style for field names, dates in ISO 8601 and UTC, money as integer cents with a currency.

## Offset pagination and its two problems

The obvious way is "skip 40, take 20":

```sql
SELECT * FROM events ORDER BY starts_at LIMIT 20 OFFSET 40;
```

1. **It gets slow.** For `OFFSET 1000000`, the database reads and throws away a million rows.
2. **It is unstable.** If a new row is inserted at the top while the user reads page 1, everything moves down, and the last item of page 1 appears again on page 2.

## Cursor (keyset) pagination

Do not say "skip N". Say "give me the rows **after this one**". With an index, the database jumps directly there.

```ts file=pagination.ts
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
```
```text output="node pagination.ts"
offset reads 100020 rows
cursor reads 20 rows
```

Three details that interviewers check:

- The order must be **unique**. Many events start at the same time, so `id` is added as a tie-breaker, in `ORDER BY` *and* in the comparison.
- Send the cursor as an opaque text (base64), so that clients do not build their own.
- Fetch `limit + 1` rows. If the extra row exists, there is a next page.

> [!WARNING]
> A real bug found by the tests of this project: PostgreSQL stores microseconds, a JavaScript `Date` only milliseconds. The cursor was a tiny bit too early, so rows appeared twice. The fix was the column type `timestamptz(3)`.

The price of cursors: no jump to "page 57". For admin tables with few rows, offset is fine.

## Filtering, sorting, versions

- Filter with query parameters: `?city=bangkok&from=2027-01-01`. Allow only known fields, and always set a **maximum limit**.
- Adding an optional field to a response is not a breaking change. Renaming, removing or changing the meaning is.
- For breaking changes, publish `/v2`, keep `/v1` running, announce an end date, and watch who still uses it.

Document the API with **OpenAPI**. Many tools can generate it from your Zod schemas, and from it a typed client.

## In TicketRush
See the [repository](../../../app/src/modules/events/repository.ts) for the query and the [service](../../../app/src/modules/events/service.ts) for the cursor.

## Interview questions

### Offset versus cursor pagination?
Offset is simple and allows page numbers, but it reads all skipped rows and shifts when data changes. Cursor pagination continues after the last seen row with an indexed comparison. It is stable and equally fast on every page, but only offers next and previous.

### PUT versus PATCH?
PUT replaces the entire resource and is idempotent. PATCH changes only the given fields. It is idempotent if it sets values, and not if it says "add 1".

### How do you version an API?
I avoid it by making only additive changes. For breaking ones, I put the version into the path, because it is visible and easy to route. Header versioning is cleaner in theory, harder to test and debug.

### How do you design a long-running operation?
Return `202 Accepted` with a job id and a status URL. The client polls it, or gets a webhook or a push message when it is done.

### What makes an API easy to use?
Consistent names, correct status codes, errors with stable codes, limits on lists, idempotency keys on creating endpoints, and up-to-date OpenAPI documentation.

## Exercises

### Improve these endpoints
`GET /getEvents`, `POST /deleteBooking?id=7`, `GET /user/7/orders/3/items/9/product`
<details>
<summary>Show the answer</summary>

`GET /events`, `DELETE /bookings/7`, `GET /products/{id}` (deep nesting makes no sense when the product has its own id).

</details>

### Sort by price
Which cursor and index do you need for "cheapest first"?
<details>
<summary>Show the answer</summary>

`ORDER BY price_cents, id`, a cursor with both values, `WHERE (price_cents, id) > ($1, $2)`, and an index on `(price_cents, id)`.

</details>

## One-liners
- **REST**: "Nouns in the URL, verbs in the method."
- **Cursor**: "Do not skip rows, continue after the last one."
- **Tie-breaker**: "A cursor needs a unique order, so I add the id."
- **Versioning**: "Add, do not change; version only when I must break something."

## Read more
- [Use The Index, Luke: No offset](https://use-the-index-luke.com/no-offset)
