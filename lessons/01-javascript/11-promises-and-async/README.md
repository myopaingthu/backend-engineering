---
title: "Promises and async/await"
summary: "Doing things later, doing them together, and not losing errors on the way."
minutes: 30
asked: often
---

# 1.11 Promises and async/await

A **promise** is a receipt for a value that will arrive later. You order coffee and get a number. The number is not coffee, but you can plan with it: "when it is ready, I will add sugar; if it fails, I will take tea".

A promise is in one of three states: **pending**, **fulfilled** (has a value) or **rejected** (has an error). Once it leaves pending, it never changes again.

```js file=basics.js
const makeCoffee = (ok) =>
  new Promise((resolve, reject) => {
    setTimeout(() => (ok ? resolve("coffee") : reject(new Error("machine broken"))), 10);
  });

// The same logic twice. async/await is easier to read
await makeCoffee(true).then((c) => `${c} + sugar`).then((c) => console.log(c));

async function morning(ok) {
  try {
    const coffee = await makeCoffee(ok);
    return `${coffee} + sugar`;
  } catch (error) {
    return `tea, because: ${error.message}`;
  }
}
console.log(await morning(true));
console.log(await morning(false));
```
```text output="node basics.js"
coffee + sugar
coffee + sugar
tea, because: machine broken
```

An `async` function always returns a promise. `return x` fulfills it, `throw e` rejects it.

## One after another, or together?

This is the most valuable performance lesson in this part. `await` in a row means waiting in a row. If the steps do not need each other, start them together.

```js file=parallel.js
const wait = (ms, value) => new Promise((r) => setTimeout(r, ms, value));
const time = async (label, fn) => {
  const start = Date.now();
  await fn();
  console.log(label, `about ${Math.round((Date.now() - start) / 50) * 50}ms`);
};

await time("in a row:", async () => {
  const user = await wait(100, "user");
  const events = await wait(100, "events");
  const ads = await wait(100, "ads");
});
await time("together:", async () => {
  const [user, events, ads] = await Promise.all([wait(100, "user"), wait(100, "events"), wait(100, "ads")]);
});
```
```text output="node parallel.js"
in a row: about 300ms
together: about 100ms
```

## The four combinators

| | Finishes when | Use for |
| --- | --- | --- |
| `Promise.all` | all succeed, or the first **fails** | you need every result |
| `Promise.allSettled` | all are done, good or bad | independent jobs, report each |
| `Promise.race` | the first one finishes, good or bad | timeouts |
| `Promise.any` | the first **success** | several sources for the same thing |

```js file=combinators.js
const ok = (ms, v) => new Promise((r) => setTimeout(r, ms, v));
const bad = (ms, m) => new Promise((_, r) => setTimeout(() => r(new Error(m)), ms));

console.log(await Promise.all([ok(5, 1), ok(1, 2)]), "<- order of the input, not of finishing");
console.log(await Promise.all([ok(20, 1), bad(1, "boom")]).catch((e) => `all failed: ${e.message}`));
console.log((await Promise.allSettled([ok(1, 1), bad(1, "boom")])).map((r) => r.status));
console.log(await Promise.any([bad(1, "mirror 1 down"), ok(5, "mirror 2")]));
```
```text output="node combinators.js"
[ 1, 2 ] <- order of the input, not of finishing
all failed: boom
[ 'fulfilled', 'rejected' ]
mirror 2
```

When `Promise.all` fails, the other operations are **not** cancelled. They keep running, and you just stop listening. To really cancel, pass an `AbortSignal`.

```js file=timeout.js
import { setTimeout as sleep } from "node:timers/promises";

try {
  // fetch(url, { signal: AbortSignal.timeout(2000) }) works the same way
  await sleep(1000, null, { signal: AbortSignal.timeout(50) });
} catch (error) {
  console.log(error.name, "/", error.cause?.name);
}
```
```text output="node timeout.js"
AbortError / TimeoutError
```

> [!WARNING]
> Never call another service without a timeout. Without one, a slow partner holds your requests open until your server runs out of connections.

## Not too many at once

`Promise.all(users.map(send))` with 50,000 users starts 50,000 calls at the same moment. Limit it. Writing this pool is a popular interview task:

```js file=pool.js
async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++; // safe: no await between reading and adding
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

let running = 0, peak = 0;
const out = await mapLimit([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
  peak = Math.max(peak, ++running);
  await new Promise((r) => setTimeout(r, 10));
  running--;
  return n * 10;
});
console.log(out, "most at once:", peak);
```
```text output="node pool.js"
[
  10, 20, 30, 40,
  50, 60, 70
] most at once: 3
```

In production, the `p-limit` package does this.

## Common mistakes

| Mistake | Result |
| --- | --- |
| Forgetting `await` | you get a promise instead of a value, and its error is unhandled |
| `items.forEach(async ...)` | nobody waits for it |
| `new Promise(async (resolve) => ...)` | errors inside are lost. Just use an async function |
| `return promise` inside `try` | the `catch` will not see its error. Write `return await promise` |
| Starting a promise and awaiting it much later | if it rejects before you attach a handler, Node treats it as unhandled and exits |

## Interview questions

### Promise.all versus Promise.allSettled?
`all` rejects as soon as one rejects, and I lose the other results. `allSettled` waits for all and tells me the status of each. I use `all` when every result is required, `allSettled` for independent work such as sending notifications.

### Does Promise.all run things in parallel?
It does not run anything. The operations start when I call the functions. `Promise.all` only waits for them together. I/O overlaps, but JavaScript itself still runs on one thread.

### How do you add a timeout to an async call?
Pass `AbortSignal.timeout(ms)` if the API accepts a signal, because that really stops the work. `Promise.race` with a timer only stops waiting, and the operation continues in the background.

### What happens to an unhandled rejection in Node?
Since version 15, the process exits with an error. I treat `unhandledRejection` as a bug: log it, shut down, and let the orchestrator restart the process.

### How do you process 10,000 items without overloading the database?
With limited concurrency: a small worker pool or `p-limit`, sized to the database pool. For large or important work, a job queue, which also adds retries.

## Exercises

### Write Promise.all
<details>
<summary>Show the answer</summary>

```js
function all(promises) {
  return new Promise((resolve, reject) => {
    const list = [...promises];
    const results = [];
    let left = list.length;
    if (left === 0) resolve(results);
    list.forEach((p, i) => Promise.resolve(p).then((v) => {
      results[i] = v; // by index, not push: keeps the order
      if (--left === 0) resolve(results);
    }, reject));
  });
}
```
Interviewers check three details: the empty list, the order, and values that are not promises.

</details>

### Write retry
`retry(fn, 3)` tries up to 3 times with growing pauses.
<details>
<summary>Show the answer</summary>

```js
async function retry(fn, attempts, delay = 100) {
  for (let i = 1; ; i++) {
    try { return await fn(); }
    catch (err) {
      if (i >= attempts) throw err;
      await new Promise((r) => setTimeout(r, delay * 2 ** (i - 1) * (0.5 + Math.random() / 2)));
    }
  }
}
```
Lesson 6.2 explains the random part and when retrying is dangerous.

</details>

## One-liners
- **Promise**: "A promise is a value that settles once: fulfilled or rejected."
- **Parallel**: "Independent awaits in a row are a performance bug; start them together."
- **all vs allSettled**: "all fails fast, allSettled reports everything."
- **Timeouts**: "Every network call gets an AbortSignal with a timeout."

## Read more
- [MDN: Using promises](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Using_promises)
