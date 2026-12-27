---
title: "Narrowing and discriminated unions"
summary: "How the checker follows your if statements, and how to make it prove that no case is forgotten."
minutes: 20
asked: often
---

# 2.3 Narrowing and discriminated unions

Suppose a value is `string | number`. You cannot call `.toUpperCase()` on it, because it may be a number. But after `if (typeof x === "string")`, you can. The checker follows your code and makes the type smaller. This is **narrowing**.

```ts file=narrowing.ts
function format(value: string | number | Date | null): string {
  if (value === null) return "nothing"; // removes null
  if (typeof value === "string") return value.toUpperCase(); // string here
  if (value instanceof Date) return value.toISOString().slice(0, 10); // Date here
  return value.toFixed(2); // only number is left
}
console.log(format(null), format("abc"), format(new Date(0)), format(3));
```
```text output="node narrowing.ts"
nothing ABC 1970-01-01 3.00
```

These checks narrow: `typeof`, `instanceof`, `===`, `in`, truthiness, and functions you write yourself:

```ts file=type-guard.ts
type Ticket = { id: string; seat: string };

// "x is Ticket" tells the checker what a true answer means
function isTicket(x: unknown): x is Ticket {
  return typeof x === "object" && x !== null && "id" in x && "seat" in x;
}
const input: unknown = { id: "t1", seat: "A5" };
if (isTicket(input)) console.log(input.seat);
```
```text output="node type-guard.ts"
A5
```

The checker believes a type guard without testing it. If the body is wrong, the types lie. For larger shapes, use a validation library.

## Discriminated unions

This is the most useful pattern in TypeScript. Give every member of a union one common field with a different exact value. Check that field, and the checker knows the rest.

```ts file=result.ts
type PaymentResult =
  | { status: "paid"; ref: string }
  | { status: "declined"; reason: string }
  | { status: "pending" };

function message(result: PaymentResult): string {
  switch (result.status) {
    case "paid": return `Thank you! Reference ${result.ref}`; // ref exists only here
    case "declined": return `Sorry: ${result.reason}`;
    case "pending": return "Still working on it";
    default: return result satisfies never; // see below
  }
}
console.log(message({ status: "paid", ref: "p_1" }));
console.log(message({ status: "declined", reason: "no funds" }));
```
```text output="node result.ts"
Thank you! Reference p_1
Sorry: no funds
```

## Never forget a case

Look at the `default` line. After three cases, nothing is left, so `result` has the type `never`. Next month a colleague adds `{ status: "refunded" }` and forgets this function. Then `result` is no longer `never`, and **the build fails at exactly this line**. The compiler gives you a to-do list of every place to update.

## Errors as values

Throwing is right for unexpected problems. For expected outcomes, returning a union forces the caller to deal with failure:

```ts file=errors-as-values.ts
type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

function parseQuantity(text: string): Result<number, "not_a_number" | "out_of_range"> {
  const n = Number(text);
  if (!Number.isInteger(n)) return { ok: false, error: "not_a_number" };
  if (n < 1 || n > 6) return { ok: false, error: "out_of_range" };
  return { ok: true, value: n };
}
for (const text of ["4", "x", "9"]) {
  const r = parseQuantity(text);
  console.log(r.ok ? `book ${r.value}` : `error: ${r.error}`);
}
```
```text output="node errors-as-values.ts"
book 4
error: not_a_number
error: out_of_range
```

## In TicketRush
The [worker](../../../app/src/worker.ts) switches on `data.type` and ends with `data satisfies never`, so a new domain event cannot be ignored by accident.

## Interview questions

### What is a discriminated union?
A union of object types that share one literal field, such as `type` or `status`. Checking that field narrows to exactly one member. It makes impossible states impossible: a declined payment cannot have a receipt number.

### How do you make a switch exhaustive?
In the default branch, assign the value to `never`, for example with `value satisfies never`. If someone adds a new member and misses this switch, compilation fails there.

### What is a type predicate?
A function returning `x is T`. When it returns true, the checker treats the argument as T. The body is not verified, so it must be correct.

### Why did narrowing disappear inside my callback?
The checker assumes that a `let` variable or a property may have changed by the time the callback runs. Copy it into a `const` first.

## Exercises

### Fix the design
```ts
type Upload = { loading: boolean; error?: string; url?: string };
```
Which nonsense states does it allow? Rewrite it.
<details>
<summary>Show the answer</summary>

It allows loading together with an error, or neither url nor error when done.
```ts
type Upload =
  | { state: "loading" }
  | { state: "failed"; error: string }
  | { state: "done"; url: string };
```

</details>

## One-liners
- **Narrowing**: "The checker follows my control flow and shrinks the type."
- **Discriminated union**: "One shared literal field tells you which shape you have."
- **Exhaustive**: "satisfies never turns a forgotten case into a compile error."

## Read more
- [TypeScript: Narrowing](https://www.typescriptlang.org/docs/handbook/2/narrowing.html)
