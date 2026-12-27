---
title: "EventEmitter and AsyncLocalStorage"
summary: "Announce that something happened, and carry a request id through every function without passing it."
minutes: 20
asked: sometimes
---

# 3.5 EventEmitter and AsyncLocalStorage

## EventEmitter: a radio station

One part of your program announces "booking confirmed". It does not know who listens. The email code, the statistics code and the logger can each tune in. Many Node classes work this way: servers, sockets, streams, `process`.

```js file=emitter.js
import { EventEmitter } from "node:events";

const bookings = new EventEmitter();
bookings.on("confirmed", (b) => console.log("email to", b.user));
bookings.on("confirmed", (b) => console.log("statistics +1"));
bookings.once("confirmed", () => console.log("first sale ever!")); // one time only

console.log("before emit");
bookings.emit("confirmed", { user: "Ada" });
console.log("after emit"); // emit waited: listeners run synchronously, in order
bookings.emit("confirmed", { user: "Bob" });
```
```text output="node emitter.js"
before emit
email to Ada
statistics +1
first sale ever!
after emit
email to Bob
statistics +1
```

Three things surprise people:

1. **`emit` is synchronous.** A slow listener slows down the emitter.
2. **The event `"error"` is special.** With no listener for it, the process crashes.
3. **Async listeners are not awaited**, and their rejections are not caught by the emitter.

```js file=error-event.js
import { EventEmitter, once } from "node:events";

try {
  new EventEmitter().emit("error", new Error("nobody listens"));
} catch (error) {
  console.log("thrown:", error.message);
}

// Wait for one event with a promise, and a timeout
const socket = new EventEmitter();
setTimeout(() => socket.emit("open", "hello"), 10);
const [greeting] = await once(socket, "open", { signal: AbortSignal.timeout(1000) });
console.log(greeting);
```
```text output="node error-event.js"
thrown: nobody listens
hello
```

> [!WARNING]
> An EventEmitter lives inside one process. If the process dies, the event is lost, and other instances never hear it. For work that must happen, such as sending a ticket, use a queue (lesson 5.5).

Node prints a warning when one event has more than 10 listeners. Usually it means you add a listener on every request and never remove it.

## AsyncLocalStorage: context that follows the request

You want every log line to show which request it belongs to. Passing `requestId` as a parameter through 20 functions is painful. A global variable does not work, because many requests run at the same time in one process.

`AsyncLocalStorage` is a storage that follows the chain of async calls. Languages with one thread per request call this "thread-local storage".

```js file=context.js
import { AsyncLocalStorage } from "node:async_hooks";
import { setTimeout as sleep } from "node:timers/promises";

const context = new AsyncLocalStorage();
const log = (text) => console.log(`[${context.getStore()?.requestId ?? "-"}] ${text}`);

async function saveBooking() { // knows nothing about requests
  await sleep(10);
  log("saved");
}
async function handle(requestId) {
  await context.run({ requestId }, async () => {
    log("start");
    await saveBooking();
  });
}
await Promise.all([handle("req-1"), handle("req-2")]); // they overlap, but do not mix
log("outside");
```
```text output="node context.js"
[req-1] start
[req-2] start
[req-1] saved
[req-2] saved
[-] outside
```

Good uses: request ids, the current user for audit logs, tracing. Bad use: hiding real inputs of your business functions, which makes them hard to understand and test.

## In TicketRush
The [middleware](../../../app/src/middleware/requestContext.ts) opens a context for each request, and the [logger](../../../app/src/lib/logger.ts) adds it to every line.

## Interview questions

### Is EventEmitter asynchronous?
No. `emit` calls the listeners one after another, synchronously, in the order they were added. If a listener should run later, it must schedule that itself.

### What happens when an "error" event has no listener?
Node throws the error, which normally ends the process. So I always attach an error handler to streams, sockets and clients.

### What problem does AsyncLocalStorage solve?
Data per request in a single process with overlapping requests. A value set with `run` is visible in everything called from there, across awaits and timers, but not in other requests.

### EventEmitter or message queue?
The emitter is for loose coupling inside one process: fast, but not durable. A queue survives crashes, retries, and works across processes. If losing the event would matter to a customer, I use a queue.

## Exercises

### Find the memory leak
```js
app.get("/stream", (req, res) => {
  prices.on("change", (p) => res.write(`${p}\n`));
});
```
<details>
<summary>Show the answer</summary>

Each request adds a listener that is never removed, and it keeps `res` in memory. Name the function and remove it: `res.on("close", () => prices.off("change", send))`.

</details>

## One-liners
- **emit**: "emit is a synchronous function call to all listeners."
- **error**: "An error event without a listener crashes the process."
- **AsyncLocalStorage**: "Per-request storage that survives await."

## Read more
- [Node.js: Asynchronous context tracking](https://nodejs.org/api/async_context.html)
