---
title: "Validating real data with Zod"
summary: "Types cannot check what users send. A schema can, and it gives you the type for free."
minutes: 20
asked: often
---

# 2.6 Validating real data with Zod

TypeScript believes you. If you write `req.body as Booking`, it nods, even when the body is `{"quantity": "DROP TABLE"}`. Everything that enters your program from outside must be checked by code that actually runs:

request bodies, query strings and headers · environment variables · other companies' APIs · messages from a queue · files

A **schema** describes valid data once. From it you get a run-time check *and* the static type.

```ts file=schema.ts
import { z } from "zod";

const NewBooking = z.object({
  eventId: z.string().regex(/^\d+$/),
  quantity: z.number().int().min(1).max(6),
  note: z.string().trim().max(200).optional(),
});
type NewBooking = z.infer<typeof NewBooking>; // { eventId: string; quantity: number; note?: string }

const good = NewBooking.parse({ eventId: "42", quantity: 2, note: "  window  ", isAdmin: true });
console.log(good); // note trimmed, and the unknown field isAdmin removed

const bad = NewBooking.safeParse({ eventId: "abc", quantity: 99 });
if (!bad.success) for (const i of bad.error.issues) console.log(`${i.path.join(".")}: ${i.message}`);
```
```text output="node schema.ts"
{ eventId: '42', quantity: 2, note: 'window' }
eventId: Invalid string: must match pattern /^\d+$/
quantity: Too big: expected number to be <=6
```

`parse` throws on bad data. `safeParse` returns a result object instead.

> [!TIP]
> "Parse, don't validate." A check that returns true leaves you with the same untrusted value. Parsing returns a **new, clean value** with a trustworthy type. After the border, the rest of your code needs no checks.

Dropping unknown fields is a security feature. If you pass the raw body to your database layer, a client could send `"role": "admin"`. This attack is called **mass assignment**.

## Text that should be numbers

Query strings and environment variables are always text. `coerce` converts first and then checks.

```ts file=coerce.ts
import { z } from "zod";

const Query = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.enum(["date", "price"]).default("date"),
});
console.log(Query.parse({ limit: "50" }));
console.log(Query.parse({}));
console.log(Query.safeParse({ limit: "9999" }).success); // always limit the limit

// A trap: Boolean("false") is true. Use stringbool for flags
console.log(z.coerce.boolean().parse("false"), z.stringbool().parse("false"));
```
```text output="node coerce.ts"
{ limit: 50, sort: 'date' }
{ limit: 20, sort: 'date' }
false
true false
```

## Rules across fields, and unions

```ts file=refine.ts
import { z } from "zod";

const Period = z.object({ from: z.coerce.date(), to: z.coerce.date() })
  .refine((p) => p.from < p.to, { path: ["to"], error: "must be after from" });
console.log(Period.safeParse({ from: "2027-02-01", to: "2027-01-01" }).error?.issues[0]);

// A discriminated union gives precise errors, because it knows which shape was meant
const Payment = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("card"), token: z.string().startsWith("tok_") }),
  z.object({ kind: z.literal("voucher"), code: z.string().length(8) }),
]);
console.log(Payment.safeParse({ kind: "voucher", code: "X" }).error?.issues[0]?.path);
```
```text output="node refine.ts"
{ code: 'custom', path: [ 'to' ], message: 'must be after from' }
[ 'code' ]
```

## Choosing a library

| Library | Choose it for |
| --- | --- |
| **Zod** | the default: largest ecosystem, great TypeScript support |
| **Valibot** | very small bundles (browser, serverless) |
| **ArkType** | TypeScript-like syntax and high speed |
| **Ajv / TypeBox** | JSON Schema: OpenAPI, Fastify, very high throughput |
| **class-validator** | NestJS projects that use decorators on classes |

Zod, Valibot and ArkType share an interface called **Standard Schema**, so many frameworks accept any of them.

## In TicketRush
[`config.ts`](../../../app/src/config.ts) validates the environment at startup and refuses to start if it is wrong. Every route parses its input on the first line, and the [error handler](../../../app/src/middleware/errorHandler.ts) turns a `ZodError` into a 400.

## Interview questions

### Why validate at run time if you use TypeScript?
Types are erased. They describe what I expect, but cannot stop a client from sending something else. A schema checks the real value at the border and gives me the type.

### Where do you validate?
At every trust boundary: HTTP input, environment, messages, and third-party responses. Inside the application I trust the types. Business rules, such as "enough tickets left", belong in the service, inside the transaction.

### What is mass assignment?
Saving a request body directly, so that a client can set fields it should not, such as `role` or `price`. A schema that lists the allowed fields and drops the rest prevents it.

### What status code for invalid input?
400 is common for anything malformed or invalid. Some teams use 422 for well-formed input that breaks a rule. Choose one, document it, and return a list of field errors.

### Client-side validation exists. Why repeat it on the server?
The client is under the user's control and can be skipped with curl. Client checks are for a good experience, server checks are for safety.

## Exercises

### Password change schema
`current`, `next` (at least 12 characters), `confirm`. `next` must equal `confirm` and differ from `current`.
<details>
<summary>Show the answer</summary>

```ts
const ChangePassword = z.object({ current: z.string(), next: z.string().min(12).max(128), confirm: z.string() })
  .refine((v) => v.next === v.confirm, { path: ["confirm"], error: "does not match" })
  .refine((v) => v.next !== v.current, { path: ["next"], error: "must be different" });
```
The maximum matters too: hashing a 10 MB password is a way to overload your server.

</details>

## One-liners
- **Why**: "Types check my code; schemas check the world."
- **Parse**: "Parse at the border, trust inside."
- **Unknown fields**: "The schema is an allow-list, which stops mass assignment."

## Read more
- [Zod documentation](https://zod.dev/)
- [Parse, don't validate](https://lexi-lambda.github.io/blog/2019/11/05/parse-don-t-validate/)
