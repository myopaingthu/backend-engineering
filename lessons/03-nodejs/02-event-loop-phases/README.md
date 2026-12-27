---
title: "Event loop phases and nextTick"
summary: "Timers, poll, check: the exact order inside Node, and the difference between setImmediate and nextTick."
minutes: 20
asked: often
---

# 3.2 Event loop phases and nextTick

Lesson 1.10 gave the general rule: stack, then microtasks, then one task. Node splits the "tasks" into **phases** and walks through them in a circle.

```text
   +-> timers          setTimeout, setInterval whose time has come
   |   pending         a few leftover system callbacks
   |   poll            network and file callbacks. Waits here when there is nothing to do
   |   check           setImmediate
   +-- close           'close' events, e.g. a socket was destroyed

   Between any two callbacks: first process.nextTick, then promise microtasks
```

```js file=order.js
import { readFile } from "node:fs";

readFile(import.meta.filename, () => {
  // We are now inside the poll phase
  setTimeout(() => console.log("4 timeout: timers phase of the NEXT round"), 0);
  setImmediate(() => console.log("3 immediate: check phase comes right after poll"));
  Promise.resolve().then(() => console.log("2 promise"));
  process.nextTick(() => console.log("1 nextTick"));
});
```
```text output="node order.js"
1 nextTick
2 promise
3 immediate: check phase comes right after poll
4 timeout: timers phase of the NEXT round
```

## setTimeout(0) or setImmediate: which is first?

- **Inside an I/O callback**: `setImmediate` always wins, as above, because check comes directly after poll.
- **At the top level of a script**: not guaranteed. A timer of 0 is really 1 ms, and whether that millisecond has passed when the loop starts depends on your machine.

Interviewers ask this to see if you say "it depends" and know why.

## The names are the wrong way round

`process.nextTick` runs *before* the loop continues, so it is the immediate one. `setImmediate` runs on the next check phase, so it is closer to a "next tick". The names cannot be changed any more.

```js file=starve.js
let ticks = 0;
let immediateRan = false;
setImmediate(() => { immediateRan = true; });

function tick() {
  if (++ticks < 1000) process.nextTick(tick); // stays before the loop continues
  else console.log("after 1000 nextTicks, did setImmediate run?", immediateRan);
}
process.nextTick(tick);
setImmediate(() => console.log("now it did:", immediateRan));
```
```text output="node starve.js"
after 1000 nextTicks, did setImmediate run? false
now it did: true
```

Endless `nextTick` calls block the server completely. Use `setImmediate` to split work.

## When is nextTick right?

To let the caller finish its line before something happens. For example, an event emitted in a constructor would be lost, because nobody could attach a listener yet:

```js file=nexttick-use.js
import { EventEmitter } from "node:events";

class Connection extends EventEmitter {
  constructor() {
    super();
    process.nextTick(() => this.emit("ready")); // after the caller has attached listeners
  }
}
new Connection().on("ready", () => console.log("ready was received"));
```
```text output="node nexttick-use.js"
ready was received
```

In your own code, `queueMicrotask` does the same job and works in browsers too.

## Measure the loop

If the loop is late, every user waits. **Event loop delay** is the most important health number of a Node process.

```js file=measure-delay.js
import { monitorEventLoopDelay } from "node:perf_hooks";

const delay = monitorEventLoopDelay({ resolution: 10 });
delay.enable();
await new Promise((r) => setTimeout(r, 50));

const end = Date.now() + 200;
while (Date.now() < end) {} // somebody blocks the loop for 200 ms

await new Promise((r) => setTimeout(r, 50));
delay.disable();
console.log("worst delay was over 150ms:", delay.max / 1e6 > 150); // values are nanoseconds
```
```text output="node measure-delay.js"
worst delay was over 150ms: true
```

Prometheus clients export this number by default. Alert when the 99th percentile stays above about 100 ms.

## Interview questions

### What are the phases of the event loop?
Timers, pending callbacks, poll, check, close. Poll handles I/O and is where the loop waits. Check runs `setImmediate`. Between callbacks, the `nextTick` queue and then the microtask queue are emptied.

### process.nextTick versus setImmediate?
`nextTick` runs right after the current operation, before promises and before the loop continues, so it can starve I/O. `setImmediate` runs in the check phase, after I/O has had its chance. To break up work I use `setImmediate`.

### setTimeout 0 versus setImmediate?
Inside an I/O callback, `setImmediate` is first. In the main script the order is not guaranteed, because it depends on whether 1 ms has already passed.

### How would you detect a blocked event loop in production?
Export event loop delay with `monitorEventLoopDelay` or a Prometheus client, alert on p99, and take a CPU profile while it is high to find the function.

## Exercises

### Order, please
```js
setImmediate(() => console.log("A"));
process.nextTick(() => console.log("B"));
Promise.resolve().then(() => { console.log("C"); process.nextTick(() => console.log("D")); });
console.log("E");
```
What does it print when saved as a CommonJS file?
<details>
<summary>Show the answer</summary>

`E B C D A`. Sync, nextTick queue, microtasks, then the nextTick added inside the microtask, then the check phase. In an ES module, the main body is itself run from a promise, so `C` comes before `B`. Knowing this detail impresses interviewers.

</details>

## One-liners
- **Phases**: "Timers, poll, check, with nextTick and microtasks emptied in between."
- **Names**: "nextTick is sooner than setImmediate, despite the names."
- **Health**: "Event loop delay is the pulse of a Node process."

## Read more
- [Node.js: Event loop, timers and nextTick](https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick)
