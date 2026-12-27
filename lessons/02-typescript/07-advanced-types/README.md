---
title: "Conditional types, infer and brands"
summary: "Type-level if statements, pulling types apart, and making a UserId different from an OrderId."
minutes: 25
asked: sometimes
level: advanced
---

# 2.7 Conditional types, infer and brands

You will *read* these types in libraries more often than you write them. Interviews for senior roles like them. We go step by step.

## An if for types

`A extends B ? X : Y` reads: "if A fits into B, then X, otherwise Y".

```ts file=conditional.ts
type IsString<T> = T extends string ? "yes" : "no";
const a: IsString<"hi"> = "yes";
const b: IsString<42> = "no";

// Given a union, the condition runs once per member. This is called distribution
type OnlyStrings<T> = T extends string ? T : never; // never vanishes from a union
const c: OnlyStrings<"x" | 1 | "y" | true> = "x"; // the type is "x" | "y"
console.log(a, b, c);
```
```text output="node conditional.ts"
yes no x
```

Now you know how `Exclude` is made: `T extends U ? never : T`.

## infer: give a name to a part

`infer U` means "whatever is here, call it U".

```ts file=infer.ts
type ItemOf<T> = T extends (infer U)[] ? U : never;
type MyAwaited<T> = T extends Promise<infer U> ? MyAwaited<U> : T;
type MyReturn<F> = F extends (...args: any[]) => infer R ? R : never;

const item: ItemOf<string[]> = "a string";
const value: MyAwaited<Promise<Promise<number>>> = 42;
const result: MyReturn<() => { ok: boolean }> = { ok: true };
console.log(item, value, result);
```
```text output="node infer.ts"
a string 42 { ok: true }
```

## Text types

```ts file=template-literal.ts
type Entity = "booking" | "event";
type Action = "created" | "deleted";
type EventName = `${Entity}.${Action}`; // all four combinations
const e: EventName = "booking.created";

// Read the parameter names out of a route path
type Params<P extends string> =
  P extends `${string}:${infer Name}/${infer Rest}` ? Name | Params<Rest>
  : P extends `${string}:${infer Name}` ? Name
  : never;
const p: Record<Params<"/events/:eventId/seats/:seatId">, string> = { eventId: "1", seatId: "A5" };
console.log(e, p);
```
```text output="node template-literal.ts"
booking.created { eventId: '1', seatId: 'A5' }
```

This is how modern routers know that `req.params.eventId` exists.

## Branded types: same shape, different meaning

TypeScript compares shapes, so any string fits where a string is expected. Then this compiles: `cancel(userId, bookingId)` with the arguments swapped. A **brand** adds an invisible label.

```ts file=brands.ts
declare const brand: unique symbol;
type Brand<T, Name> = T & { readonly [brand]: Name };

type UserId = Brand<string, "UserId">;
type BookingId = Brand<string, "BookingId">;

// The only door in: check, then label
const toUserId = (s: string): UserId => {
  if (!/^\d+$/.test(s)) throw new Error("bad user id");
  return s as UserId;
};
const toBookingId = (s: string) => s as BookingId;

const cancel = (booking: BookingId, by: UserId) => `booking ${booking} cancelled by ${by}`;
const user = toUserId("7");
const booking = toBookingId("42");
console.log(cancel(booking, user));
// @ts-expect-error: swapped arguments no longer compile
cancel(user, booking);
```
```text output="node brands.ts"
booking 42 cancelled by 7
```

At run time a branded value is still a plain string, so it costs nothing.

## Assignability in one minute

A function that accepts `Animal` can be used where one accepting `Dog` is needed, because it can deal with any dog. The reverse is unsafe. So function **parameters** go in the opposite direction (contravariant) from **return values** (covariant). `strictFunctionTypes`, part of `strict`, checks this.

## In TicketRush
[`Jsonified<T>`](../../../app/src/lib/cache.ts) is a recursive conditional type. A cached value has been through JSON, so every `Date` in it is now a `string`, and the type says so.

## Interview questions

### What does infer do?
Inside a conditional type, it captures part of the matched type under a name. `ReturnType` is `F extends (...args: any) => infer R ? R : any`.

### What is a distributive conditional type?
When the checked type is a plain type parameter and receives a union, the condition is applied to each member and the results are joined. To avoid it, wrap both sides in a tuple: `[T] extends [U]`.

### What is a branded type and why use one?
A normal type plus a unique marker that exists only for the checker. It stops me from mixing up values of the same shape, such as ids, or raw and validated email addresses.

### When are advanced types too much?
When colleagues cannot read them or the editor becomes slow. In application code, I write a simple duplicate before a clever type. In shared libraries, the effort can pay off for every caller.

## Exercises

### Write MyExclude and MyParameters
<details>
<summary>Show the answer</summary>

```ts
type MyExclude<T, U> = T extends U ? never : T;
type MyParameters<F> = F extends (...args: infer A) => any ? A : never;
```

</details>

### Keys by value type
Write `KeysOfType<T, V>`: the names of all properties of `T` whose value is of type `V`.
<details>
<summary>Show the answer</summary>

```ts
type KeysOfType<T, V> = { [K in keyof T]: T[K] extends V ? K : never }[keyof T];
```
Map every key to itself or `never`, then read all values as a union.

</details>

## One-liners
- **Conditional**: "A extends B ? X : Y is an if for types, and it runs per member of a union."
- **infer**: "infer names a part of a type so I can return it."
- **Brand**: "Brands make a UserId and a BookingId incompatible at zero run-time cost."

## Read more
- [TypeScript: Conditional types](https://www.typescriptlang.org/docs/handbook/2/conditional-types.html)
