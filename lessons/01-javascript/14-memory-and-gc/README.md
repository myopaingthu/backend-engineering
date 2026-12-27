---
title: "Garbage collection and memory leaks"
summary: "How memory is freed, the four usual leaks in servers, and how to see one happen."
minutes: 20
asked: sometimes
---

# 1.14 Garbage collection and memory leaks

You never free memory by hand in JavaScript. The **garbage collector** (GC) does it. Its question is not "will this be used again?" but the simpler "**can anything still reach this?**"

It starts from the roots: global variables, module variables and the current call stack. It follows every reference. Whatever it cannot reach is garbage. So a memory leak in JavaScript means: *something you no longer need is still reachable*.

## Why it is fast: two generations

Most objects die young. A request comes in, you create some objects, send the answer, and they are useless. V8 uses this:

- **Young generation**: small, cleaned often, takes about a millisecond.
- **Old generation**: objects that survived two cleanings move here. Cleaned rarely, costs more.

## Seeing a leak

```js file=leak.js
const mb = () => { global.gc(); return Math.round(process.memoryUsage().heapUsed / 1024 / 1024); };
const before = mb();

const cache = new Map(); // module level: reachable forever
function handleRequest(id) {
  const body = new Array(10_000).fill(id); // about 80 KB
  cache.set(id, body); // the leak: nobody ever deletes it
}
for (let i = 0; i < 500; i++) handleRequest(i);
console.log("grew by more than 30 MB:", mb() - before > 30);

cache.clear(); // unreachable now, so the GC can take it
console.log("back to normal:", mb() - before < 5);
```
```text output="node --expose-gc leak.js"
grew by more than 30 MB: true
back to normal: true
```

## The four usual leaks in a server

1. **A cache without a limit.** Every `Map` or object at module level that only grows. Use an LRU cache with a maximum size.
2. **Listeners that are never removed.** `emitter.on(...)` inside a request handler. Node warns you at 11 listeners.
3. **Timers never cleared.** `setInterval` keeps its callback, and everything that callback uses, alive.
4. **Closures that hold too much.** A small callback that mentions `req` keeps the whole request alive.

```js file=listeners.js
import { EventEmitter } from "node:events";
const bus = new EventEmitter();

function onRequest(req) {
  const handler = () => console.log(req.id);
  bus.on("shutdown", handler);
  return () => bus.off("shutdown", handler); // always offer a way to clean up
}
const cleanups = [1, 2, 3].map((id) => onRequest({ id }));
console.log("listeners:", bus.listenerCount("shutdown"));
cleanups.forEach((stop) => stop());
console.log("after cleanup:", bus.listenerCount("shutdown"));
```
```text output="node listeners.js"
listeners: 3
after cleanup: 0
```

## Finding one in production

1. Watch `heapUsed` after garbage collection over hours. A healthy app goes up and down like a saw. A leak is a staircase.
2. Take a **heap snapshot**: `node --heapsnapshot-signal=SIGUSR2 app.js`, then `kill -USR2 <pid>`.
3. Take another one later. Open both in Chrome DevTools, Memory tab, and choose **Comparison**.
4. Sort by growth, click an object, and read **Retainers**: the chain that keeps it alive.

A snapshot pauses the process and contains real user data, so take it on one instance and store it carefully.

## Interview questions

### How does garbage collection work in V8?
By reachability. It marks everything reachable from the roots and frees the rest. The heap is split in generations: new objects are collected often and cheaply, survivors move to the old generation, which is collected less often, mostly on background threads.

### Do circular references leak?
No. If two objects point at each other but nothing reaches them from a root, both are collected. That was a problem in old reference-counting collectors.

### What are common memory leaks in Node?
Unbounded caches, event listeners added per request, forgotten intervals, and closures that keep large objects. All of them are the same thing: something long-lived points to something that should be short-lived.

### How would you investigate growing memory in production?
Confirm the trend after GC, take two heap snapshots some time apart, compare them, and follow the retainers of the objects that grew. As first aid, restart instances on a schedule, but that does not fix it.

### WeakMap and WeakRef?
A WeakMap holds its keys weakly: when nothing else uses the key, the entry disappears. It is good for data attached to objects. WeakRef points to an object without keeping it alive, and is rarely needed.

## Exercises

### Find three leaks
```js
const sessions = {};
app.get("/live", (req, res) => {
  sessions[req.id] = req;
  bus.on("news", (n) => res.write(n));
  setInterval(() => res.write("ping"), 1000);
});
```
<details>
<summary>Show the answer</summary>

`sessions` keeps every request, the listener is never removed, and the interval never stops. On `res.on("close", ...)`, delete the session, call `bus.off` with the same function, and `clearInterval`.

</details>

## One-liners
- **GC**: "The collector frees what is unreachable, not what is unused."
- **Leak**: "A leak is a long-lived object pointing to something short-lived."
- **Debugging**: "Two heap snapshots, compare, follow the retainers."

## Read more
- [Node.js: Memory diagnostics](https://nodejs.org/en/learn/diagnostics/memory)
