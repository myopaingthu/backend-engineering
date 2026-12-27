---
title: "How JavaScript runs"
summary: "The language, the engine and the runtime are three different things, and knowing which is which explains most surprises."
minutes: 15
asked: often
---

# 1.1 How JavaScript runs

When you type `node hello.js`, several layers work together. People call all of them "JavaScript", and that makes bugs hard to discuss. Let's separate them once.

| Layer | What it is | Examples |
| --- | --- | --- |
| **ECMAScript** | The written rules of the language. A document, not a program | `const`, `class`, `Promise`, `Array.map` |
| **Engine** | A program that follows those rules and runs your code | V8 (Chrome, Node), SpiderMonkey (Firefox), JavaScriptCore (Safari) |
| **Runtime** | The engine plus tools for the outside world: files, network, timers | Node.js, browsers, Deno, Bun |
| **Operating system** | Does the real work with disk, network and memory | Linux, macOS, Windows |

Think of a restaurant. ECMAScript is the cookbook. The engine is the chef: one person with one pair of hands. The runtime is the whole kitchen: ovens, timers, delivery. The chef puts bread in the oven and moves on to the next dish instead of standing there. That is how one JavaScript thread serves thousands of users.

## The language has no input or output

This surprises people: the ECMAScript rules contain **no** way to read a file, call a server, wait one second, or even print text. `console.log`, `setTimeout`, `fetch` and `fs` are all gifts from the runtime. That is why `document` exists in Chrome but not in Node, even though both use the same engine.

```js file=who-provides-it.js
// From the language itself: works in every engine
console.log("Array.map  ", typeof [].map);
console.log("Promise    ", typeof Promise);

// From the runtime: may or may not exist
console.log("setTimeout ", typeof setTimeout);
console.log("fetch      ", typeof fetch);
console.log("process    ", typeof process, " <- Node only");
console.log("document   ", typeof document, " <- browser only");
```
```text output="node who-provides-it.js"
Array.map   function
Promise     function
setTimeout  function
fetch       function
process     object  <- Node only
document    undefined  <- browser only
```

## What the engine does with your code

Is JavaScript compiled or interpreted? Both. V8 works in steps:

```text
your code
   -> parser          checks the grammar, builds a tree (the AST)
   -> Ignition        turns the tree into bytecode and starts running it at once
   -> JIT compilers   functions that run often ("hot") become fast machine code
   -> deoptimize      if a guess was wrong, go back to bytecode
```

JIT means "just in time": compile while the program runs. To make fast code, V8 guesses. If `add(a, b)` has only ever received numbers, it compiles a version for numbers. Pass a string one day and the guess fails, so V8 throws that fast version away. This is a **deoptimization**. The practical lesson is simple: keep the types and shapes of your data consistent.

```js file=order.js
console.log("1. normal code runs first");

setTimeout(() => console.log("4. timer: the runtime calls us back"), 0);
Promise.resolve().then(() => console.log("3. promise: before any timer"));

console.log("2. still normal code");
```
```text output="node order.js"
1. normal code runs first
2. still normal code
3. promise: before any timer
4. timer: the runtime calls us back
```

Even with a delay of `0`, the timer runs last. `setTimeout` means "not before 0 ms", never "right now". Lesson 1.10 explains the full order.

## "JavaScript is single-threaded"

More exact: **your JavaScript runs on one thread, with one call stack**. The runtime around it uses more threads. Node has a pool of 4 for file work, DNS lookups, compression and password hashing, and V8 cleans memory on background threads. So waiting is cheap, but calculating is expensive: a loop that takes 2 seconds stops *every* user for 2 seconds.

```js file=blocking.js
const start = Date.now();
const ms = () => `${Math.round((Date.now() - start) / 100) * 100}ms`;

setTimeout(() => console.log("wanted at 100ms, ran at", ms()), 100);

// Heavy work on the only thread. The timer is ready, but nobody is free to run it.
while (Date.now() - start < 500) {}
console.log("heavy work finished at", ms());
```
```text output="node blocking.js"
heavy work finished at 500ms
wanted at 100ms, ran at 500ms
```

## Common mistakes

| People say | What is true |
| --- | --- |
| "JavaScript is interpreted" | V8 interprets bytecode first, then compiles hot code |
| "`setTimeout` is JavaScript" | It is a runtime API. The language has no timers |
| "The event loop is part of V8" | It belongs to the runtime: libuv in Node, the browser in Chrome |
| "Node has one thread" | One thread for *your code*, several for everything else |

## Interview questions

### Explain ECMAScript, JavaScript, V8 and Node.js in 30 seconds.
ECMAScript is the specification. JavaScript is the language that follows it. V8 is an engine that runs it. Node.js is a runtime: it embeds V8 and adds files, network, timers and an event loop through a library called libuv. Example: `Array.prototype.map` comes from the spec and V8 implements it, while `fs.readFile` comes from Node and is not in the spec at all.

### Is JavaScript compiled or interpreted?
The specification does not say, so it depends on the engine. V8 compiles source to bytecode, interprets it, compiles hot functions to machine code, and deoptimizes when an assumption about types breaks.

### What exactly is single-threaded in Node?
The execution of your JavaScript: one call stack per process (or per worker). libuv's thread pool, V8's garbage collector and the JIT compilers use other threads. Network sockets need no threads at all: the operating system reports which ones are ready.

### One slow endpoint makes every other endpoint slow. Why?
Something synchronous is blocking the event loop, such as a big `JSON.stringify`, a sort, or a `*Sync` function. Confirm it by measuring event loop delay, find it with a CPU profile, then move the work to a worker thread or a job queue.

## Exercises

### Predict the order
Without running it, what does this print?
```js
console.log("A");
setTimeout(() => console.log("B"), 0);
Promise.resolve().then(() => console.log("C"));
console.log("D");
```
<details>
<summary>Show the answer</summary>

`A D C B`. Normal code runs first (A, D). Then promise callbacks (C). Then timers (B).

</details>

### Language or runtime?
Sort these: `JSON.parse`, `console.log`, `Map`, `Buffer`, `queueMicrotask`, `async/await`.
<details>
<summary>Show the answer</summary>

Language: `JSON.parse`, `Map`, `async/await`. Runtime: `console.log`, `Buffer` (Node only), `queueMicrotask`.

</details>

## One-liners
- **Engine vs runtime**: "The engine executes JavaScript; the runtime gives it I/O, timers and an event loop."
- **Compiled or interpreted**: "Both: V8 runs bytecode first, then JIT-compiles the hot parts."
- **Single-threaded**: "One thread runs my JavaScript; the runtime uses others behind the scenes."
- **Blocking**: "In Node, one CPU-heavy request blocks every request in that process."

## Read more
- [Node.js: Don't block the event loop](https://nodejs.org/en/learn/asynchronous-work/dont-block-the-event-loop)
- [MDN: JavaScript execution model](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Execution_model)
