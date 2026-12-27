---
title: "Closures"
summary: "A function remembers the variables around it, even after the outer function has finished."
minutes: 25
asked: often
---

# 1.5 Closures

A **closure** is a function together with the variables it can see from where it was written. Every function in JavaScript has this ability. You notice it when an inner function outlives the outer one.

Imagine a person leaving a house with a backpack. The house is gone, but the things in the backpack are still there. The function is the person, and its closure is the backpack.

```js file=counter.js
function createCounter() {
  let count = 0; // normally gone when createCounter returns...
  return {
    add: () => ++count, // ...but these functions still use it, so it stays alive
    read: () => count,
  };
}

const visits = createCounter();
visits.add();
visits.add();
const errors = createCounter(); // a second call makes a second, separate `count`
errors.add();

console.log(visits.read(), errors.read());
console.log(visits.count); // nobody can reach it from outside: it is private
```
```text output="node counter.js"
2 1
undefined
```

Two facts to remember:

1. Each **call** of the outer function creates a new set of variables.
2. A closure holds the **variable itself**, not a copy of its value. If the variable changes later, the closure sees the new value.

```js file=live-variable.js
let price = 50;
const show = () => console.log(price);
price = 80;
show(); // the current value, not the value from when show was created
```
```text output="node live-variable.js"
80
```

## Where you use this every day

**Configuration.** Give a function its settings once, use it many times. Express middleware is exactly this.

```js file=factory.js
// requireRole("admin") returns a function that remembers "admin"
const requireRole = (role) => (request) =>
  request.user?.role === role ? "allowed" : `needs role: ${role}`;

const adminOnly = requireRole("admin");
console.log(adminOnly({ user: { role: "admin" } }));
console.log(adminOnly({ user: { role: "guest" } }));
```
```text output="node factory.js"
allowed
needs role: admin
```

**Remembering results.** The cache below is private and lives as long as the returned function.

```js file=memoize.js
function memoize(fn) {
  const cache = new Map();
  return (key) => {
    if (!cache.has(key)) cache.set(key, fn(key));
    return cache.get(key);
  };
}

const slowSquare = (n) => { console.log("  calculating", n); return n * n; };
const square = memoize(slowSquare);
console.log(square(9));
console.log(square(9)); // no calculation this time
```
```text output="node memoize.js"
  calculating 9
81
81
```

**Run only once.** Interviewers love this small one:

```js file=once.js
function once(fn) {
  let called = false;
  let result;
  return (...args) => {
    if (!called) { called = true; result = fn(...args); }
    return result;
  };
}
const connect = once(() => { console.log("connecting..."); return "connection"; });
connect();
console.log(connect());
```
```text output="node once.js"
connecting...
connection
```

## The cost: closures keep memory alive

As long as the function exists, everything it uses exists. This is a frequent source of memory leaks in servers.

```js
const listeners = [];
function handleRequest(req) {
  const bigBody = req.body; // maybe 5 MB
  listeners.push(() => console.log(bigBody.id)); // never removed: 5 MB leaks per request
}
```

The `memoize` above has the same problem: its `Map` grows forever. In production, use a cache with a size limit, such as `lru-cache` (lesson 5.3).

## In TicketRush
[`requireRole`](../../../app/src/middleware/auth.ts) is a function that returns middleware, and the [cache helper](../../../app/src/lib/cache.ts) keeps its map of running requests in module scope.

## Interview questions

### What is a closure?
A function plus the scope it was created in. It lets the function use outer variables even after the outer function has returned. I use closures for private state, for configured functions like middleware, and for callbacks.

### Does a closure capture the value or the variable?
The variable. If it changes later, the closure sees the change. That is why the `var` loop prints 3, 3, 3.

### How can closures cause memory leaks?
A reachable function keeps its captured variables reachable. If I keep adding listeners or timers and never remove them, everything they captured stays in memory. The fix is to remove them, and to capture only the small field I need, not the whole object.

### How do you make private data in JavaScript?
With a closure (variables inside a factory function) or with `#private` class fields. Private fields are shared by a class's methods and cost less memory per instance, because closure methods are created again for each object.

### Implement memoize. What is missing for production?
See above. Missing: a size limit and expiry, a correct key for several arguments, `this` handling, and for async functions, removing the entry when the promise rejects so that an error is not cached forever.

## Exercises

### Write a rate limiter
`createLimiter(3)` returns a function that returns `true` for the first 3 calls and `false` after that.
<details>
<summary>Show the answer</summary>

```js
const createLimiter = (max) => { let used = 0; return () => used < max && ++used > 0; };
```
You just built the core of a fixed-window rate limiter. Lesson 5.4 adds time and Redis.

</details>

### Predict the output
```js
function make() { let n = 0; return () => n++; }
const a = make(), b = make();
a(); a(); b();
console.log(a(), b());
```
<details>
<summary>Show the answer</summary>

`2 1`. Each `make()` has its own `n`, and `n++` returns the value *before* adding.

</details>

## One-liners
- **Closure**: "A closure is a function that remembers the scope it was written in."
- **Live**: "Closures capture variables, not values."
- **Use**: "Middleware factories, private state and memoization are all closures."
- **Danger**: "Whatever a long-lived closure uses can never be garbage collected."

## Read more
- [MDN: Closures](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Closures)
