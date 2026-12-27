---
title: "CPU-heavy work: workers, cluster, queues"
summary: "Three ways to get past one thread, and how to choose."
minutes: 25
asked: often
---

# 3.8 CPU-heavy work: workers, cluster, queues

Your API needs to create PDF tickets, and each takes 300 ms of pure calculation. On the main thread, everyone else waits 300 ms. What now?

| Tool | What it is | Use for |
| --- | --- | --- |
| **Worker threads** | more JavaScript threads in the same process | calculations whose result the request needs |
| **Cluster / several instances** | more copies of the whole server | more requests per second, on all CPU cores |
| **Job queue** | another process does it later | slow work the user need not wait for |

## See the difference

```js file=fib-worker.js
import { parentPort, workerData } from "node:worker_threads";

const fib = (n) => (n < 2 ? n : fib(n - 1) + fib(n - 2));
parentPort.postMessage(fib(workerData));
```
```js file=worker-demo.js
import { Worker } from "node:worker_threads";
import { once } from "node:events";

const fib = (n) => (n < 2 ? n : fib(n - 1) + fib(n - 2));

/** How often did a 5 ms heartbeat get its turn while `work` was running? */
async function heartbeats(work) {
  let beats = 0;
  const timer = setInterval(() => beats++, 5);
  await new Promise((r) => setTimeout(r, 0));
  await work();
  clearInterval(timer);
  return beats;
}

const onMain = await heartbeats(async () => fib(35));
const onWorker = await heartbeats(async () => {
  const worker = new Worker(new URL("./fib-worker.js", import.meta.url), { workerData: 35 });
  await once(worker, "message");
});
console.log("on the main thread, others got a turn:", onMain > 0);
console.log("on a worker thread, others got a turn:", onWorker > 0);
```
```text output="node worker-demo.js"
on the main thread, others got a turn: false
on a worker thread, others got a turn: true
```

Each worker has its own V8, its own memory and its own event loop. Threads do not share variables. Data sent with `postMessage` is **copied**, which costs time for large objects. Two ways around it: *transfer* an `ArrayBuffer` (it moves, and the sender loses it), or share memory with `SharedArrayBuffer`.

## Use a pool

Starting a worker takes tens of milliseconds and several megabytes. Do not start one per request. Keep a few alive and give them jobs. **Piscina** is the standard library for this.

```js file=hash-task.js
export default function countPrimes(limit) {
  let count = 0;
  for (let n = 2; n < limit; n++) {
    let prime = true;
    for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
    if (prime) count++;
  }
  return count;
}
```
```js file=pool.js
import { Piscina } from "piscina";

const pool = new Piscina({
  filename: new URL("./hash-task.js", import.meta.url).href,
  maxThreads: 2, // about one per CPU core
  maxQueue: 100, // refuse work instead of collecting it forever
});
console.log(await Promise.all([10_000, 20_000, 30_000].map((n) => pool.run(n))));
await pool.close();
```
```text output="node pool.js"
[ 1229, 2262, 3245 ]
```

Before you write a worker, check whether an async version already exists. `crypto.scrypt`, `zlib.gzip` and image libraries like `sharp` already use other threads.

## Cluster: more copies of the server

The `node:cluster` module starts several processes that share one port. Each handles its own requests. They share **no memory**, so sessions, rate limit counters and caches must live in Redis.

Today most teams do not use the module directly. They start several containers and let Kubernetes or a load balancer spread the requests. The result is the same, and it also works across machines.

## How to choose

```text
Must the user wait for the result?
  no  -> job queue. Answer 202 now, work later          (lesson 5.5)
  yes -> is it CPU work?
           no  -> normal async code is enough
           yes -> worker pool
Too many requests in total, each one cheap?  -> more instances
```

## Interview questions

### Worker threads versus cluster versus child processes?
Workers are threads in one process, made for CPU work, with cheap messages and optional shared memory. Cluster runs several copies of the server to use all cores for requests. Child processes run other programs, or isolate risky code completely.

### Do worker threads make I/O faster?
No. I/O is already asynchronous. Workers only help with calculation, and for I/O they add cost.

### How many workers should a pool have?
About the number of CPU cores available to the container, or one less to leave room for the main thread. More threads than cores just take turns.

### How do workers communicate?
With messages. Data is copied by structured clone, transferred without a copy for `ArrayBuffer`, or shared with `SharedArrayBuffer`, where I need `Atomics` to avoid races.

### A report endpoint slows down the entire API. What do you do?
Confirm with event loop delay and a CPU profile. If the user can wait, turn it into a background job with status 202. If not, move the calculation to a worker pool, or let the database do the aggregation.

## Exercises

### Pick the tool
(a) resize an uploaded photo to five sizes, (b) call three APIs and merge the results, (c) check a password hash at login, (d) 5,000 cheap requests per second on an 8-core machine.
<details>
<summary>Show the answer</summary>

(a) a job queue, with `sharp` in the worker. (b) `Promise.all`. (c) the async function of argon2 or scrypt, which already uses the thread pool. (d) about 8 instances behind a load balancer.

</details>

## One-liners
- **Workers**: "Worker threads are for CPU work, not for I/O."
- **Cluster**: "Cluster copies the whole server; the copies share nothing, so state goes to Redis."
- **Queue**: "If the user need not wait, it belongs in a queue."

## Read more
- [Node.js: Worker threads](https://nodejs.org/api/worker_threads.html)
