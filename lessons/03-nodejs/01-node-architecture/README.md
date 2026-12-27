---
title: "Inside Node.js"
summary: "V8, libuv, the thread pool, and why one thread can serve ten thousand connections."
minutes: 20
asked: often
---

# 3.1 Inside Node.js

Node.js is a program written in C++ that joins two big pieces:

- **V8** runs your JavaScript.
- **libuv** talks to the operating system: network, files, timers. It also contains the event loop.

```text
your code  (JavaScript, one thread)
   |  calls fs.readFile, http, crypto...
Node's built-in modules  (JavaScript + C++)
   |
 libuv ----+---- network sockets -> the operating system tells us when data is ready (no threads)
           +---- files, DNS lookup, crypto, zlib -> a pool of 4 threads
```

## Blocking and non-blocking

Most of a server's time is spent waiting: for the database, for disk, for other services. Compare two restaurants. In the first, each waiter serves one table and stands there while the kitchen cooks. In the second, one waiter takes an order, passes it on, and goes to the next table. Node is the second.

That is why Node is excellent at **I/O-bound** work (waiting for others) and poor at **CPU-bound** work (calculating), because there is only one waiter.

## Two ways to wait

**Network**: the operating system can watch thousands of sockets and report which are ready (epoll on Linux, kqueue on macOS). No thread sits waiting. This is how one process holds ten thousand connections.

**Files, `dns.lookup`, `crypto.pbkdf2`/`scrypt`, `zlib`**: these block at a low level, so libuv runs them on a **thread pool with 4 threads**. When you start a fifth, it waits for a free thread. We can watch that:

```js file=thread-pool.js
import { pbkdf2 } from "node:crypto";

const start = performance.now();
const hash = () => new Promise((resolve) =>
  pbkdf2("password", "salt", 300_000, 64, "sha512", () => resolve(performance.now() - start)));

const times = await Promise.all(Array.from({ length: 4 * 2 }, hash));
const firstDone = Math.min(...times);
const lastDone = Math.max(...times);
// Eight hashes, four threads: the second group can only start when the first has finished
console.log("the last took more than 1.5x as long as the first:", lastDone > firstDone * 1.5);
```
```text output="UV_THREADPOOL_SIZE=4 node thread-pool.js"
the last took more than 1.5x as long as the first: true
```

If your app does many file, compression or hashing operations, set `UV_THREADPOOL_SIZE` before starting Node. A full pool is a sneaky problem: the CPU looks idle, but every file read and DNS lookup is slow.

## Sync, callback, promise

```js file=three-styles.js
import { readFileSync, readFile } from "node:fs";
import { readFile as readFileAsync } from "node:fs/promises";

const file = import.meta.filename;

console.log("sync finished:", readFileSync(file, "utf8").length > 0); // blocks everyone
readFile(file, "utf8", (error, text) => console.log("callback finished:", !error && text.length > 0));
console.log("the program goes on");
const text = await readFileAsync(file, "utf8"); // the modern way
console.log("promise finished:", text.length > 0);
```
```text output="node three-styles.js" volatile
sync finished: true
the program goes on
callback finished: true
promise finished: true
```

**Rule:** functions ending in `Sync` are fine during startup and in scripts. Never use them while serving requests.

Callbacks in Node follow the **error-first** convention: `(error, result)`. `util.promisify` turns such a function into one that returns a promise.

## Interview questions

### How can Node handle many connections with one thread?
It never waits. Network sockets are watched by the operating system, and Node only runs JavaScript when there is something to do. For each request, that is typically a millisecond or less of real work. The rest is waiting, which costs nothing.

### What is libuv?
A C library that gives Node its event loop, asynchronous network and file access on every operating system, timers, child processes, and a thread pool for operations that have no good asynchronous version.

### What uses the thread pool? What does not?
Uses it: most of `fs`, `dns.lookup`, async `crypto` functions such as `pbkdf2` and `scrypt`, and `zlib`. Does not: TCP, HTTP, `dns.resolve`, and pure JavaScript.

### When is Node the wrong choice?
For heavy calculation, such as video encoding or model training, as the main job. You can use worker threads or a separate service in another language for that part. For APIs, real-time apps and gateways, Node is a very good fit.

### How does this compare with PHP-FPM or Laravel?
PHP-FPM gives each request its own process, which blocks while waiting, and all memory is cleared at the end. Node serves all requests in one process. So waiting is cheaper, but a CPU-heavy request hurts everyone, and variables at module level survive between requests, so leaks and shared state become your responsibility.

## Exercises

### Explain the symptom
A service resizes nothing and calculates nothing, but reads many small files and calls other services by host name. Under load the CPU is at 20% and everything is slow. What do you suspect?
<details>
<summary>Show the answer</summary>

The thread pool is full. File reads and `dns.lookup` compete for 4 threads. Raise `UV_THREADPOOL_SIZE`, cache the files, and reuse connections with keep-alive so that fewer DNS lookups are needed.

</details>

## One-liners
- **Node**: "V8 runs the JavaScript, libuv does the waiting."
- **Strength**: "Node is great at waiting and bad at calculating."
- **Thread pool**: "Four threads by default, for files, DNS lookup, crypto and zlib, not for the network."

## Read more
- [libuv design overview](https://docs.libuv.org/en/v1.x/design.html)
