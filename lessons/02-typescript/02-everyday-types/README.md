---
title: "Everyday types"
summary: "Objects, unions, optional fields, type versus interface, and why unknown beats any."
minutes: 20
asked: often
---

# 2.2 Everyday types

You need surprisingly few tools for most code. Here they are.

```ts file=basics.ts
// Inference: TypeScript often knows already. Do not write what it can see
const city = "Bangkok"; // type: "Bangkok"
let count = 0; // type: number

// Write types at the borders: function parameters and exported results
type Venue = {
  readonly id: string; // cannot be reassigned through this type
  name: string;
  seats?: number; // may be missing: number | undefined
  tags: string[];
};

function describe(venue: Venue): string {
  // The checker forces you to think about the missing case
  return `${venue.name} (${venue.seats ?? "unknown"} seats, ${venue.tags.join(", ")})`;
}
console.log(describe({ id: "v1", name: "Hall 1", tags: ["indoor"] }));
```
```text output="node basics.ts"
Hall 1 (unknown seats, indoor)
```

## Unions: one of several

A **union** `A | B` means "either". A union of exact strings, called **literal types**, is the best way to describe a status.

```ts file=unions.ts
type Status = "held" | "confirmed" | "expired";

function canPay(status: Status): boolean {
  return status === "held";
}
console.log(canPay("held"));

// @ts-expect-error: typo caught: "confirmd" is not a Status
canPay("confirmd");

// Get a union from a list, so that values and type cannot drift apart
const ROLES = ["customer", "organizer"] as const;
type Role = (typeof ROLES)[number]; // "customer" | "organizer"
const isRole = (x: string): x is Role => (ROLES as readonly string[]).includes(x);
console.log(isRole("organizer"), isRole("king"));
```
```text output="node unions.ts"
true
true false
```

An **intersection** `A & B` means "both at once": it combines the properties of both types.

## type or interface?

Both describe objects. The differences are small:

| | `interface` | `type` |
| --- | --- | --- |
| Object shapes | yes | yes |
| Unions, tuples, mapped types | no | yes |
| Extend | `extends` | `&` |
| Declare twice to add fields | yes, they merge | error |

A simple rule: use `type` by default, and `interface` when others should extend it, for example when adding `user` to Express's `Request`. Consistency in one project matters more than the choice.

## any, unknown, never and void

```ts file=unknown.ts
const parsed: unknown = JSON.parse('{"price": 50}');

// @ts-expect-error: unknown must be checked before use
parsed.price;

if (typeof parsed === "object" && parsed !== null && "price" in parsed) {
  console.log("safe to use:", parsed.price);
}

const loose: any = "text";
try {
  loose.toFixed(2); // no complaint from the checker, and then...
} catch (e) {
  console.log((e as Error).message);
}
```
```text output="node unknown.ts"
safe to use: 50
loose.toFixed is not a function
```

- `any` turns checking **off**, and spreads to everything it touches.
- `unknown` means "I do not know yet, so check first". Use it for outside data.
- `never` means "cannot happen": the type of a function that always throws, or of a case you have ruled out.
- `void` means "the result is not to be used".

## Arrays, tuples and records

```ts file=collections.ts
const point: [x: number, y: number] = [3, 4]; // a tuple: fixed length, named positions
const prices: Record<string, number> = { vip: 200, normal: 50 };

// With noUncheckedIndexedAccess, a lookup may be undefined. That is honest
const price = prices["child"];
console.log(point[0], price?.toFixed(2) ?? "no such ticket type");
```
```text output="node collections.ts"
3 no such ticket type
```

## In TicketRush
[Domain events](../../../app/src/lib/outbox.ts) are a union with one shape per event type, and [`tsconfig.json`](../../../tsconfig.json) turns on `noUncheckedIndexedAccess`.

## Interview questions

### type versus interface?
Interfaces can be extended and merged, which suits public APIs of libraries. Types can also express unions, tuples and computed types. For plain objects they are equivalent. I use `type` by default and stay consistent.

### any versus unknown?
Both accept every value. `any` lets me do anything with it, unchecked. `unknown` lets me do nothing until I narrow it. So outside data should be `unknown`.

### Why prefer string unions over enums?
Unions are erased, readable in logs and JSON, and work with type stripping. A TypeScript `enum` generates an object at run time, and numeric enums accept unexpected numbers.

### What does `as const` do?
It makes literals exact and read-only: `["a", "b"] as const` has the type `readonly ["a", "b"]`, not `string[]`. I use it to derive a union type from a list.

### What does readonly guarantee?
Only that this type does not allow writing. It is a check at compile time. At run time the object can still be changed through another reference.

## Exercises

### Model it
Write a type for a payment method that is either a card (`last4`) or a bank transfer (`iban`), and never both or neither.
<details>
<summary>Show the answer</summary>

```ts
type PaymentMethod =
  | { kind: "card"; last4: string }
  | { kind: "bank"; iban: string };
```
Compare with `{ last4?: string; iban?: string }`, which allows both and neither. Make wrong states impossible to write.

</details>

## One-liners
- **Unions**: "I model states as unions so impossible states do not compile."
- **unknown**: "unknown is the type-safe any."
- **Inference**: "Annotate the borders, let inference do the inside."

## Read more
- [TypeScript: Everyday types](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html)
