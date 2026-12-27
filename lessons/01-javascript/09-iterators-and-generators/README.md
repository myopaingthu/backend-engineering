---
title: "Iterators and generators"
summary: "How for...of works inside, and how to process a million rows without loading a million rows."
minutes: 20
asked: sometimes
---

# 1.9 Iterators and generators

`for...of`, spread and destructuring work on arrays, strings, Maps and Sets. How do they know what to do with each? They all follow one small agreement, the **iteration protocol**:

- An object is **iterable** if it has a method named `Symbol.iterator`.
- That method returns an **iterator**: an object with `next()`.
- Each `next()` returns `{ value, done }`.

A ticket machine at a bank is a good picture. You press the button and get the next number. The machine does not print all numbers in advance.

```js file=protocol.js
const countdown = {
  from: 3,
  [Symbol.iterator]() {
    let n = this.from;
    return { next: () => (n > 0 ? { value: n--, done: false } : { value: undefined, done: true }) };
  },
};
for (const n of countdown) console.log(n);
console.log([...countdown], Math.max(...countdown)); // everything that iterates now accepts it
```
```text output="node protocol.js"
3
2
1
[ 3, 2, 1 ] 3
```

## Generators write iterators for you

A function marked with `*` can pause. `yield` hands out one value and freezes the function until somebody asks for the next.

```js file=generator.js
function* steps() {
  console.log("  (started)");
  yield "reserve seat";
  console.log("  (resumed)");
  yield "take payment";
}
const it = steps(); // nothing has run yet
console.log(it.next().value);
console.log(it.next().value);
console.log(it.next());
```
```text output="node generator.js"
  (started)
reserve seat
  (resumed)
take payment
{ value: undefined, done: true }
```

Because values are made only on request, a generator can even be infinite. This is called **lazy** evaluation.

```js file=lazy.js
function* ids() { let n = 1; while (true) yield n++; }

// Iterator helpers work step by step, without building arrays in between
const firstEvenSquares = ids().filter((n) => n % 2 === 0).map((n) => n * n).take(4);
console.log([...firstEvenSquares]);
```
```text output="node lazy.js"
[ 4, 16, 36, 64 ]
```

## Async generators: the backend superpower

Imagine exporting every booking. Loading all of them can fill the memory. An async generator hides the paging, and the caller sees one simple loop:

```js file=paging.js
// Pretend this is an API or a database query
async function fetchPage(cursor) {
  const all = ["a", "b", "c", "d", "e"];
  const items = all.slice(cursor, cursor + 2);
  const next = cursor + 2 < all.length ? cursor + 2 : null;
  console.log(`  fetched page at ${cursor}`);
  return { items, next };
}

async function* allBookings() {
  let cursor = 0;
  while (cursor !== null) {
    const page = await fetchPage(cursor);
    yield* page.items; // hand them out one by one
    cursor = page.next;
  }
}

for await (const booking of allBookings()) {
  console.log(booking);
  if (booking === "c") break; // the last page is never fetched
}
```
```text output="node paging.js"
  fetched page at 0
a
b
  fetched page at 2
c
```

Only one page is in memory at any time, and the next is fetched only when needed. That is **backpressure**: a slow reader automatically slows down the source. Node streams (lesson 3.4) are async iterables too.

## Common mistakes

| Mistake | Fix |
| --- | --- |
| Spreading an infinite generator | `.take(n)` first |
| Using a generator object twice | it is finished after one loop. Call the function again |
| Forgetting cleanup when the reader stops early | `try { ... } finally { close() }` inside the generator runs on `break` |

## Interview questions

### What is the difference between an iterable and an iterator?
An iterable has a `Symbol.iterator` method that returns an iterator. The iterator has `next()` and remembers the position. An array is iterable, and each `for...of` asks it for a new iterator.

### What is a generator good for in production?
Processing large data step by step: paging through an API or database, reading files line by line, or building pipelines, all with constant memory.

### for...of versus for...in?
`for...of` gives values of an iterable. `for...in` gives property names, including inherited ones, and is not meant for arrays.

### What is for await...of?
A loop over an async iterable: it waits for each value before running the body. It processes items one after another. For parallel work, use a concurrency-limited pool.

## Exercises

### Write chunk
A generator `chunk(items, size)` that yields arrays of `size` items. Useful for inserting rows in batches.
<details>
<summary>Show the answer</summary>

```js
function* chunk(items, size) {
  let batch = [];
  for (const item of items) {
    batch.push(item);
    if (batch.length === size) { yield batch; batch = []; }
  }
  if (batch.length) yield batch;
}
```
It accepts any iterable, not only arrays.

</details>

## One-liners
- **Protocol**: "Anything with Symbol.iterator works with for...of, spread and destructuring."
- **Generator**: "A generator is a function that can pause and produce values on demand."
- **Async generator**: "I use async generators to page through large data with constant memory."

## Read more
- [MDN: Iterators and generators](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Iterators_and_generators)
