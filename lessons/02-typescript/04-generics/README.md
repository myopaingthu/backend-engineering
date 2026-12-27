---
title: "Generics"
summary: "Types with a blank to fill in, so one function can serve many types without losing information."
minutes: 20
asked: often
---

# 2.4 Generics

You want a function that returns the first item of any array. What is its return type? With `any`, the information is lost. With `string`, it works only for strings.

A **generic** has a placeholder for a type, usually called `T`. It is filled in when the function is used. A normal function takes values as arguments. A generic one also takes a type as argument, and TypeScript usually finds it by itself.

```ts file=first.ts
function first<T>(items: T[]): T | undefined {
  return items[0];
}
const n = first([10, 20]); // T is number, so n is number | undefined
const s = first(["a", "b"]); // T is string
console.log(n?.toFixed(1), s?.toUpperCase());
```
```text output="node first.ts"
10.0 A
```

Read `<T>` as: "for some type T, which the caller decides".

## Constraints: T must have something

Inside the function, T could be anything, so you may not use any property. `extends` sets a minimum requirement.

```ts file=constraints.ts
// "T is any type that has an id"
function indexById<T extends { id: string }>(items: T[]): Map<string, T> {
  return new Map(items.map((item) => [item.id, item]));
}
const users = indexById([{ id: "u1", name: "Ada" }]);
console.log(users.get("u1")?.name); // still knows about name

// keyof T = the names of T's properties. K must be one of them
function pluck<T, K extends keyof T>(items: T[], key: K): T[K][] {
  return items.map((item) => item[key]);
}
const events = [{ name: "Jazz", cents: 5000 }, { name: "Rock", cents: 7000 }];
console.log(pluck(events, "cents")); // number[]
// @ts-expect-error: "price" is not a property of the events
pluck(events, "price");
```
```text output="node constraints.ts"
Ada
[ 5000, 7000 ]
```

`T[K]` is an **indexed access type**: "the type of property K in T".

## Generic types

```ts file=page.ts
type Page<T> = { items: T[]; nextCursor: string | null };

async function fetchAll<T>(load: (cursor: string | null) => Promise<Page<T>>): Promise<T[]> {
  const all: T[] = [];
  let cursor: string | null = null;
  do {
    const page: Page<T> = await load(cursor);
    all.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return all;
}
const names = await fetchAll(async (c) =>
  c === null ? { items: ["a", "b"], nextCursor: "2" } : { items: ["c"], nextCursor: null });
console.log(names);
```
```text output="node page.ts"
[ 'a', 'b', 'c' ]
```

You already use many: `Promise<T>`, `Map<K, V>`, `Array<T>`.

## A real one: a typed event bus

```ts file=event-bus.ts
type Events = {
  "booking.held": { bookingId: string };
  "event.sold_out": { eventId: string; at: Date };
};

class Bus<E extends Record<string, unknown>> {
  #handlers = new Map<keyof E, Set<(payload: any) => void>>();
  on<K extends keyof E>(name: K, fn: (payload: E[K]) => void): void {
    this.#handlers.set(name, (this.#handlers.get(name) ?? new Set()).add(fn));
  }
  emit<K extends keyof E>(name: K, payload: E[K]): void {
    this.#handlers.get(name)?.forEach((fn) => fn(payload));
  }
}
const bus = new Bus<Events>();
bus.on("booking.held", (p) => console.log("held", p.bookingId)); // p is fully typed
bus.emit("booking.held", { bookingId: "b1" });
// @ts-expect-error: wrong payload for this event
bus.emit("booking.held", { eventId: "e1" });
```
```text output="node event-bus.ts"
held b1
held undefined
```

The last line of output, `held undefined`, is that mistake at work: Node only strips types, so the wrong call still ran. The checker would have stopped it before you started the program.

## When not to use generics

If the type parameter appears only once, you do not need it. `function log<T>(x: T): void` is the same as `function log(x: unknown): void`. A generic connects two or more places: input to output, or one argument to another.

## In TicketRush
[`cached<T>(key, ttl, load)`](../../../app/src/lib/cache.ts) returns what `load` returns, and [`withTransaction<T>`](../../../app/src/db/pool.ts) returns what your callback returns.

## Interview questions

### What are generics for?
To write code that works with many types while keeping the relation between them. `first<T>(items: T[]): T` promises that the result has the same type as the items. With `any`, that relation is lost.

### What does `T extends X` mean?
In a generic parameter, it is a requirement: T must be assignable to X, so inside the function I may use what X guarantees.

### What is `K extends keyof T` used for?
For safe access by property name. The compiler knows the allowed keys, and `T[K]` is the exact type of that property.

### Can I check a generic type at run time?
No. T is erased, so `x instanceof T` is impossible. Pass something real along: a class, a function or a Zod schema.

## Exercises

### Type a groupBy
<details>
<summary>Show the answer</summary>

```ts
function groupBy<T, K extends string>(items: T[], key: (item: T) => K): Partial<Record<K, T[]>> {
  const out: Partial<Record<K, T[]>> = {};
  for (const item of items) (out[key(item)] ??= []).push(item);
  return out;
}
```
`Partial`, because a group may have no items.

</details>

### Type a memoize
It must keep the argument and result types of the function it wraps.
<details>
<summary>Show the answer</summary>

```ts
function memoize<A extends string | number, R>(fn: (arg: A) => R): (arg: A) => R {
  const cache = new Map<A, R>();
  return (arg) => {
    if (!cache.has(arg)) cache.set(arg, fn(arg));
    return cache.get(arg)!;
  };
}
```

</details>

## One-liners
- **Generics**: "A generic is a type parameter that ties inputs to outputs."
- **Constraint**: "extends says the least that T must have."
- **Rule**: "If T appears only once, I do not need it."

## Read more
- [TypeScript: Generics](https://www.typescriptlang.org/docs/handbook/2/generics.html)
