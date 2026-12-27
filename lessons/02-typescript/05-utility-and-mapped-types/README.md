---
title: "Utility types, keyof and satisfies"
summary: "Build new types from old ones, so that one change updates everything."
minutes: 20
asked: often
---

# 2.5 Utility types, keyof and satisfies

You have a `User` type. The create form has no `id`. The update form has every field optional. The public version has no password. Do not write four types by hand: they will drift apart. **Derive** them.

```ts file=derive.ts
type User = { id: string; email: string; name: string; passwordHash: string; createdAt: Date };

type NewUser = Omit<User, "id" | "createdAt">; // everything except these
type UserPatch = Partial<Pick<User, "email" | "name">>; // only these, all optional
type PublicUser = Omit<User, "passwordHash">;

function toPublic(user: User): PublicUser {
  const { passwordHash, ...rest } = user; // the type alone removes nothing at run time!
  return rest;
}
const patch: UserPatch = { name: "Ada" };
const user: User = { id: "1", email: "a@x.dev", name: "A", passwordHash: "secret", createdAt: new Date(0) };
console.log(toPublic({ ...user, ...patch }));
```
```text output="node derive.ts"
{
  id: '1',
  email: 'a@x.dev',
  name: 'Ada',
  createdAt: 1970-01-01T00:00:00.000Z
}
```

## The ones to know

| Type | Meaning |
| --- | --- |
| `Partial<T>` / `Required<T>` | all fields optional / all required |
| `Pick<T, K>` / `Omit<T, K>` | keep / remove fields |
| `Readonly<T>` | no writing |
| `Record<K, V>` | an object with keys K and values V |
| `Exclude<U, X>` / `Extract<U, X>` | remove / keep members of a union |
| `NonNullable<T>` | without null and undefined |
| `ReturnType<F>` / `Parameters<F>` | what a function returns / takes |
| `Awaited<P>` | the value inside a promise |

```ts file=from-functions.ts
async function loadEvent(id: string) {
  return { id, name: "Jazz", available: 42 };
}
// No need to write this type again: ask the function
type EventView = Awaited<ReturnType<typeof loadEvent>>;
const e: EventView = await loadEvent("7");
console.log(e.available);

// Record with a union forces you to handle every member
type Status = "held" | "confirmed" | "expired";
const labels: Record<Status, string> = { held: "Waiting for payment", confirmed: "Paid", expired: "Too late" };
console.log(labels["held"]);
```
```text output="node from-functions.ts"
42
Waiting for payment
```

`typeof` in a type position means "the type of this value". It is a different thing from the run-time `typeof`.

## Mapped types: how they are made

Utility types are not magic. A **mapped type** loops over keys. These are the real definitions, more or less:

```ts file=mapped.ts
type MyPartial<T> = { [K in keyof T]?: T[K] };
type MyReadonly<T> = { readonly [K in keyof T]: T[K] };
type MyPick<T, K extends keyof T> = { [P in K]: T[P] };

// Your own: turn each field into a function that checks it
type Validators<T> = { [K in keyof T]: (value: T[K]) => boolean };
const check: Validators<{ name: string; age: number }> = {
  name: (v) => v.length > 0, // v is string
  age: (v) => v >= 18, // v is number
};
console.log(check.name("Ada"), check.age(12));

const p: MyPartial<{ a: number }> = {};
const q: MyPick<{ a: number; b: string }, "b"> = { b: "x" };
console.log(p, q);
```
```text output="node mapped.ts"
true false
{} { b: 'x' }
```

## satisfies: check without losing detail

An annotation (`const x: T`) checks the value but then forgets its details. `satisfies` checks and keeps the exact type.

```ts file=satisfies.ts
type Route = { path: `/${string}`; auth: boolean };

const routes = {
  events: { path: "/v1/events", auth: false },
  bookings: { path: "/v1/bookings", auth: true },
} satisfies Record<string, Route>;

console.log(routes.events.path); // the key "events" is known, so a typo is an error
// @ts-expect-error: with `: Record<string, Route>` this typo would compile
routes.evnts;
```
```text output="node satisfies.ts"
/v1/events
```

## Interview questions

### Name some utility types and where you use them.
`Partial` for update payloads, `Pick` and `Omit` for views of an entity, `Record` for lookups that must cover every member of a union, `Awaited<ReturnType<typeof fn>>` to reuse a function's result type.

### What is a mapped type?
A type that builds an object type by looping over keys: `{ [K in keyof T]: ... }`. `Partial`, `Readonly` and `Pick` are defined this way.

### Does Omit remove the field at run time?
No. It only changes the type. If I return the original object, the password hash still goes to the client. I must remove it in code, or select only the needed columns in SQL.

### satisfies versus a type annotation?
Both check the value. With an annotation the variable has the annotated type, so exact keys and literals are lost. `satisfies` keeps the inferred type.

## Exercises

### Make selected fields optional
Write `Optional<T, K>`: like `T`, but the keys `K` may be missing.
<details>
<summary>Show the answer</summary>

```ts
type Optional<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;
```

</details>

### Deep readonly
<details>
<summary>Show the answer</summary>

```ts
type DeepReadonly<T> = T extends (...args: any[]) => any ? T
  : T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> } : T;
```

</details>

## One-liners
- **Derive**: "One source type, everything else derived with Pick, Omit and Partial."
- **Mapped types**: "A mapped type is a loop over keys at the type level."
- **satisfies**: "satisfies checks the value but keeps its exact type."
- **Careful**: "Omit hides a field from the compiler, not from the client."

## Read more
- [TypeScript: Utility types](https://www.typescriptlang.org/docs/handbook/utility-types.html)
