---
title: "The JavaScript coding round"
summary: "Debounce, throttle, deep clone, event emitter, LRU cache and friends, written the way interviewers want them."
minutes: 45
asked: often
---

# 1.15 The JavaScript coding round

Live coding rounds repeat the same dozen tasks. The point is rarely the final code. Interviewers watch how you work, so use a routine:

1. **Repeat** the task in your words and ask about edge cases.
2. **Write the example calls** first.
3. **Solve the simple case**, run it, then improve.
4. **Say the cost** and what production would need.

## Debounce and throttle

Both limit how often a function runs. **Debounce** waits until the calls stop: an elevator door that restarts its timer each time somebody enters. Use it for a search box. **Throttle** runs at most once per period: use it for scroll events or progress updates.

```js file=debounce-throttle.js
function debounce(fn, ms) {
  let timer;
  return function (...args) {
    clearTimeout(timer); // every call cancels the previous plan
    timer = setTimeout(() => fn.apply(this, args), ms);
  };
}

function throttle(fn, ms) {
  let last = -Infinity;
  return function (...args) {
    const now = Date.now();
    if (now - last < ms) return;
    last = now;
    fn.apply(this, args);
  };
}

let searches = 0, scrolls = 0;
const search = debounce(() => searches++, 30);
const scroll = throttle(() => scrolls++, 1000);
for (let i = 0; i < 10; i++) { search(); scroll(); }
await new Promise((r) => setTimeout(r, 60));
console.log("10 calls each -> searches:", searches, "scrolls:", scrolls);
```
```text output="node debounce-throttle.js"
10 calls each -> searches: 1 scrolls: 1
```

## Deep clone, with cycles

```js file=deep-clone.js
function deepClone(value, seen = new WeakMap()) {
  if (typeof value !== "object" || value === null) return value;
  if (seen.has(value)) return seen.get(value); // already copied: handles cycles
  if (value instanceof Date) return new Date(value);
  const copy = Array.isArray(value) ? [] : {};
  seen.set(value, copy); // register before going deeper
  for (const key of Object.keys(value)) copy[key] = deepClone(value[key], seen);
  return copy;
}
const a = { list: [1, { x: 2 }], when: new Date(0) };
a.self = a;
const b = deepClone(a);
console.log(b.list[1].x, b.list !== a.list, b.self === b, b.when.getTime());
```
```text output="node deep-clone.js"
2 true true 0
```

Then add: "In real code I would call `structuredClone`."

## Event emitter

```js file=emitter.js
class Emitter {
  #handlers = new Map();
  on(event, fn) {
    if (!this.#handlers.has(event)) this.#handlers.set(event, new Set());
    this.#handlers.get(event).add(fn);
    return () => this.off(event, fn);
  }
  off(event, fn) { this.#handlers.get(event)?.delete(fn); }
  once(event, fn) {
    const stop = this.on(event, (...args) => { stop(); fn(...args); });
    return stop;
  }
  emit(event, ...args) {
    // copy first: a handler may remove itself while we loop
    for (const fn of [...(this.#handlers.get(event) ?? [])]) fn(...args);
  }
}
const e = new Emitter();
e.once("sold", (id) => console.log("once", id));
const stop = e.on("sold", (id) => console.log("always", id));
e.emit("sold", 1);
e.emit("sold", 2);
stop();
e.emit("sold", 3);
```
```text output="node emitter.js"
once 1
always 1
always 2
```

## LRU cache

"Least recently used": when full, throw out the item nobody touched for the longest time. A `Map` remembers insertion order, so the first key is the oldest. Every operation is O(1).

```js file=lru.js
class LRU {
  #map = new Map();
  constructor(max) { this.max = max; }
  get(key) {
    if (!this.#map.has(key)) return undefined;
    const value = this.#map.get(key);
    this.#map.delete(key); // move to the end = most recently used
    this.#map.set(key, value);
    return value;
  }
  set(key, value) {
    this.#map.delete(key);
    this.#map.set(key, value);
    if (this.#map.size > this.max) this.#map.delete(this.#map.keys().next().value);
  }
  keys() { return [...this.#map.keys()]; }
}
const lru = new LRU(2);
lru.set("a", 1); lru.set("b", 2);
lru.get("a"); // now b is the oldest
lru.set("c", 3);
console.log(lru.keys());
```
```text output="node lru.js"
[ 'a', 'c' ]
```

## Flatten, curry, pipe

```js file=small-ones.js
const flatten = (list, depth = Infinity) =>
  list.reduce((out, x) => out.concat(Array.isArray(x) && depth > 0 ? flatten(x, depth - 1) : [x]), []);
console.log(flatten([1, [2, [3, [4]]]]), flatten([1, [2, [3]]], 1));

const curry = (fn) => function next(...args) {
  return args.length >= fn.length ? fn(...args) : (...more) => next(...args, ...more);
};
const add = curry((a, b, c) => a + b + c);
console.log(add(1)(2)(3), add(1, 2)(3));

const pipe = (...fns) => (x) => fns.reduce((value, fn) => fn(value), x);
console.log(pipe((n) => n + 1, (n) => n * 10)(4));

// Read a nested path safely
const get = (obj, path, fallback) => path.split(".").reduce((o, k) => o?.[k], obj) ?? fallback;
console.log(get({ a: { b: [{ c: 7 }] } }, "a.b.0.c"), get({}, "a.b", "none"));
```
```text output="node small-ones.js"
[ 1, 2, 3, 4 ] [ 1, 2, [ 3 ] ]
6 6
50
7 none
```

## Interview questions

### Debounce versus throttle?
Debounce runs once after the calls have been quiet for a period. Throttle runs at a steady maximum rate while calls continue. Search input is debounced, scroll or progress is throttled.

### What would you add to this memoize or LRU for production?
Expiry times, a size limit in bytes if values are large, metrics for the hit rate, and protection against many callers computing the same missing key at once.

### Why use WeakMap in deepClone?
To remember which objects were already copied, so cycles do not cause endless recursion. Being weak, it does not keep the originals alive.

## Exercises

### Group anagrams
`["eat","tea","tan","ate","nat"]` gives `[["eat","tea","ate"],["tan","nat"]]`.
<details>
<summary>Show the answer</summary>

```js
const groupAnagrams = (words) => Object.values(Object.groupBy(words, (w) => [...w].sort().join("")));
```

</details>

### Run tasks in order
Given an array of functions that return promises, run them one after another and collect results.
<details>
<summary>Show the answer</summary>

```js
async function series(tasks) {
  const results = [];
  for (const task of tasks) results.push(await task());
  return results;
}
```

</details>

### Deep equal
Compare two JSON-like values.
<details>
<summary>Show the answer</summary>

```js
function equal(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && equal(a[k], b[k]));
}
```

</details>

## One-liners
- **Debounce**: "Wait for silence, then run once."
- **Throttle**: "Run at most once per interval."
- **LRU**: "A Map keeps insertion order, so delete and re-insert makes an O(1) LRU."
- **Routine**: "Clarify, example, simple version, improve, talk about production."

## Read more
- [MDN: JavaScript reference](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference)
