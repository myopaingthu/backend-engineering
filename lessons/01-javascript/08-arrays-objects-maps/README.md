---
title: "Arrays, objects, Map and Set"
summary: "The daily tools for data, which ones change the original, and how to choose the right container."
minutes: 25
asked: sometimes
---

# 1.8 Arrays, objects, Map and Set

Backend work is mostly taking lists of things and turning them into other lists of things. This lesson is your toolbox.

## Three methods that cover most work

```js file=pipeline.js
const orders = [
  { id: 1, city: "Bangkok", cents: 5000, paid: true },
  { id: 2, city: "Yangon", cents: 3000, paid: false },
  { id: 3, city: "Bangkok", cents: 2500, paid: true },
];

const paid = orders.filter((o) => o.paid); // keep some
const ids = paid.map((o) => o.id); // change each one
const total = paid.reduce((sum, o) => sum + o.cents, 0); // combine into one value
console.log(ids, total);

console.log(Object.groupBy(orders, (o) => o.city));
```
```text output="node pipeline.js"
[ 1, 3 ] 7500
[Object: null prototype] {
  Bangkok: [
    { id: 1, city: 'Bangkok', cents: 5000, paid: true },
    { id: 3, city: 'Bangkok', cents: 2500, paid: true }
  ],
  Yangon: [ { id: 2, city: 'Yangon', cents: 3000, paid: false } ]
}
```

`reduce` can do anything, so people overuse it. If the reader needs more than a few seconds, write a `for...of` loop.

## Which methods change the original?

This is a favourite interview question and a real source of bugs.

| Changes the array | Returns a new one |
| --- | --- |
| `push`, `pop`, `shift`, `unshift` | `concat`, `[...a, x]` |
| `sort`, `reverse` | `toSorted`, `toReversed` |
| `splice` | `slice`, `toSpliced` |
| `fill`, `a[i] = x` | `map`, `filter`, `flat`, `with` |

```js file=sorting.js
const numbers = [10, 9, 1];
console.log(numbers.toSorted()); // sorts as TEXT by default: "1" < "10" < "9"
console.log(numbers.toSorted((a, b) => a - b)); // always pass a compare function
console.log(numbers); // untouched
```
```text output="node sorting.js"
[ 1, 10, 9 ]
[ 1, 9, 10 ]
[ 10, 9, 1 ]
```

## Destructuring, spread and rest

```js file=destructuring.js
const event = { id: 7, name: "Jazz", venue: { city: "Bangkok" }, internalNote: "vip list" };

// Take out what you need, rename, give defaults
const { name, venue: { city }, seats = 100 } = event;
console.log(name, city, seats);

// Rest collects what is left: a clean way to remove a field
const { internalNote, ...publicEvent } = event;
console.log(publicEvent);

// Spread copies. Later keys win
console.log({ status: "draft", ...{ status: "live" } });
```
```text output="node destructuring.js"
Jazz Bangkok 100
{ id: 7, name: 'Jazz', venue: { city: 'Bangkok' } }
{ status: 'live' }
```

## Object or Map? Array or Set?

| Use | When |
| --- | --- |
| Object | a record with known fields: `{ id, name }` |
| `Map` | a dictionary with keys that come and go, or keys that are not strings |
| Array | an ordered list, duplicates allowed |
| `Set` | "is it in there?" and unique values |

Speed matters here. `array.includes` looks at every element. `set.has` jumps directly to the answer.

```js file=set-speed.js
const N = 20_000;
const list = Array.from({ length: N }, (_, i) => `user-${i}`);
const set = new Set(list);

const time = (fn) => { const s = performance.now(); fn(); return performance.now() - s; };
const slow = time(() => list.forEach((id) => list.includes(id))); // N x N steps
const fast = time(() => list.forEach((id) => set.has(id))); // N steps
console.log(`Set is more than 20x faster: ${slow / fast > 20}`);

// Turning a list into a Map is the usual cure for a loop inside a loop
const users = [{ id: 1, name: "Ada" }, { id: 2, name: "Bob" }];
const byId = new Map(users.map((u) => [u.id, u]));
console.log(byId.get(2).name);
console.log([...new Set([3, 1, 3])]);
```
```text output="node set-speed.js"
Set is more than 20x faster: true
Bob
[ 3, 1 ]
```

**WeakMap** is a Map whose keys are objects and which does not keep them alive. Use it to attach extra data to an object you do not own: when the object goes away, so does the data.

## Common mistakes

| Mistake | Fix |
| --- | --- |
| `[10, 9, 1].sort()` | pass `(a, b) => a - b` |
| `await` inside `forEach` | `forEach` does not wait. Use `for...of` or `Promise.all(map)` |
| `find` inside a loop over a big list | build a `Map` first |
| `[...acc, x]` in a reduce over thousands of items | copies the list each time. Use `push` or a loop |
| `Array(3).map(...)` | holes are skipped. Use `Array.from({ length: 3 }, fn)` |

## Interview questions

### Map versus object?
A Map takes any type of key, remembers insertion order, knows its `size`, and has no inherited keys, so user-supplied keys are safe. Objects are right for fixed records and JSON. Maps do not turn into JSON by themselves.

### How would you remove duplicates from an array of objects by id?
`[...new Map(items.map((x) => [x.id, x])).values()]`. The Map keeps the last item for each id.

### What does sort do without a compare function?
It converts to strings and compares text, so 10 comes before 9. It also changes the original array. Sorting is stable: equal items keep their order.

### map versus forEach?
`map` returns a new array with the results. `forEach` returns nothing and is only for side effects. Neither waits for promises.

### When would you use a WeakMap?
For private data or a cache attached to objects owned by someone else. The entry can be garbage collected together with its key, so it does not leak. It cannot be looped over.

## Exercises

### Join two lists
Given `orders` with `userId` and `users` with `id`, return orders with the user's name, in O(n).
<details>
<summary>Show the answer</summary>

```js
const names = new Map(users.map((u) => [u.id, u.name]));
const result = orders.map((o) => ({ ...o, userName: names.get(o.userId) ?? "unknown" }));
```

</details>

### Top 3 words
Return the 3 most frequent words of a text.
<details>
<summary>Show the answer</summary>

```js
const counts = new Map();
for (const w of text.toLowerCase().match(/\p{L}+/gu) ?? []) counts.set(w, (counts.get(w) ?? 0) + 1);
const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3);
```

</details>

## One-liners
- **Mutation**: "sort, reverse and splice change the original; toSorted, toReversed and slice do not."
- **Lookup**: "If I call find in a loop, I should have built a Map."
- **Set**: "A Set answers 'is it in there' in constant time."
- **WeakMap**: "A WeakMap attaches data to an object without keeping it alive."

## Read more
- [MDN: Keyed collections](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Keyed_collections)
