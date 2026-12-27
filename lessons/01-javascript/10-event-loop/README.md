---
title: "The event loop"
summary: "The order in which JavaScript runs callbacks, and why one bad loop can freeze a server."
minutes: 30
asked: often
---

# 1.10 The event loop

JavaScript has one call stack, yet it handles thousands of things at once. The trick is a simple loop that never stops asking: "The stack is empty. What is next?"

There are three places where code waits:

1. **Call stack**: what is running now.
2. **Microtask queue**: promise callbacks, code after `await`, `queueMicrotask`.
3. **Task queue** (also called macrotask queue): timers, network, file callbacks.

The rule that answers almost every interview question:

> [!TIP]
> Run everything on the stack. Then empty the **whole** microtask queue. Then take **one** task. Repeat.

Think of a bank with one clerk. The person at the counter is the stack. Microtasks are quick follow-ups by the same person ("one more question"), and the clerk answers all of them. Only then does the next person in the queue, a task, come forward.

<!-- widget: event-loop -->

```js file=order.js
console.log("1 stack");

setTimeout(() => {
  console.log("5 task");
  Promise.resolve().then(() => console.log("6 microtask made inside the task"));
}, 0);
setTimeout(() => console.log("7 next task"), 0);

Promise.resolve()
  .then(() => console.log("3 microtask"))
  .then(() => console.log("4 microtask made by a microtask"));

console.log("2 stack");
```
```text output="node order.js"
1 stack
2 stack
3 microtask
4 microtask made by a microtask
5 task
6 microtask made inside the task
7 next task
```

Notice 6 before 7: the microtask queue is emptied after *every* task.

## await is a promise callback in disguise

The part of an async function before the first `await` runs immediately, like normal code. Everything after `await` becomes a microtask.

```js file=await.js
async function book() {
  console.log("2 before await: still synchronous");
  await null;
  console.log("4 after await: a microtask");
}
console.log("1");
book();
console.log("3 the caller continues");
```
```text output="node await.js"
1
2 before await: still synchronous
3 the caller continues
4 after await: a microtask
```

## Starvation: microtasks can block too

The loop does not move on until the microtask queue is empty. If microtasks keep adding microtasks, timers and requests never get a turn.

```js file=starvation.js
const start = Date.now();
setTimeout(() => console.log("timer wanted at 0ms, came after 200ms:", Date.now() - start >= 200), 0);

function again() {
  if (Date.now() - start < 200) queueMicrotask(again); // stays in the microtask queue
}
again();
```
```text output="node starvation.js"
timer wanted at 0ms, came after 200ms: true
```

With `setTimeout` or `setImmediate` in place of `queueMicrotask`, the timer would get its turn. That is the correct way to split long work:

```js file=yielding.js
const items = Array.from({ length: 300_000 }, (_, i) => i);
let ticks = 0;
const heartbeat = setInterval(() => ticks++, 1);

let sum = 0;
for (let i = 0; i < items.length; i++) {
  sum += Math.sqrt(items[i]);
  // Every 1,000 items, let the event loop serve others
  if (i % 1_000 === 0) await new Promise((resolve) => setImmediate(resolve));
}
clearInterval(heartbeat);
console.log("others got a turn while we worked:", ticks > 0);
```
```text output="node yielding.js"
others got a turn while we worked: true
```

## Node's extras

Node adds two things on top of the general model: `process.nextTick`, which runs even before promise microtasks, and separate phases for timers, network and `setImmediate`. Lesson 3.2 covers them.

## Interview questions

### Explain the event loop.
JavaScript runs one piece of code at a time on the call stack. When the stack is empty, the loop first empties the microtask queue (promises), then takes one task (a timer or I/O callback), then empties microtasks again. Slow operations happen outside, in the operating system or a thread pool, and only their callbacks come back to the loop.

### Why does a promise callback run before setTimeout(fn, 0)?
They are in different queues. Microtasks are emptied as soon as the stack is empty, before the loop takes the next task.

### Can promises block the event loop?
Yes, in two ways. The code inside a `.then` still runs on the one thread. And an endless chain of microtasks never lets the loop reach timers and I/O.

### Does async make my function run in the background?
No. `async` changes how results are delivered, not where code runs. A heavy loop inside an async function blocks everyone. Only I/O happens elsewhere. For CPU work I need a worker thread.

### What happens after await if the value is not a promise?
The rest of the function still runs later, as a microtask. `await` always gives way at least once.

## Exercises

### The famous one
```js
async function a1() { console.log("a1 start"); await a2(); console.log("a1 end"); }
async function a2() { console.log("a2"); }
console.log("script start");
setTimeout(() => console.log("timeout"), 0);
a1();
new Promise((r) => { console.log("p1"); r(); }).then(() => console.log("p2"));
console.log("script end");
```
<details>
<summary>Show the answer</summary>

`script start, a1 start, a2, p1, script end, a1 end, p2, timeout`.

The body of `new Promise(...)` is synchronous. `a1 end` was queued before `p2`, so it comes first.

</details>

### Spot the freeze
A route does `for (const u of users) await sendNow(u)` with 100,000 users, where `sendNow` is `async` but only calls `crypto.pbkdf2Sync`. Does `await` keep the server responsive?
<details>
<summary>Show the answer</summary>

No. Each `await` only creates a microtask, and the loop never reaches network events until all are done. Use the async `crypto.pbkdf2`, or a queue with a worker.

</details>

## One-liners
- **The rule**: "Stack first, then all microtasks, then one task."
- **await**: "Everything after await is a microtask."
- **async**: "async does not mean background; my code still runs on the one thread."
- **Splitting work**: "To let others run, yield with setImmediate, not with a promise."

## Read more
- [Node.js: The event loop](https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick)
