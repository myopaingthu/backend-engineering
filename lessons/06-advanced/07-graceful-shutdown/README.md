---
title: "Health checks and graceful shutdown"
summary: "Deploy at noon without a single failed request."
minutes: 20
asked: sometimes
---

# 6.7 Health checks and graceful shutdown

You deploy ten times a week. Each time, old processes are stopped and new ones started. If you simply kill a process, the requests in progress die with it: users see errors, payments hang in the middle.

A good shop does not switch off the lights at closing time. It locks the entrance, serves the customers inside, and then closes.

## Two different questions

| | Liveness: `/healthz` | Readiness: `/readyz` |
| --- | --- | --- |
| Question | Is the process alive? | Should it get traffic now? |
| If the answer is no | restart it | send no new requests, do not restart |
| Checks | nothing external | database reachable, not shutting down |

> [!WARNING]
> Never check the database in the liveness probe. If the database has a short problem, Kubernetes would restart *all* your healthy instances at once and turn a small problem into a big one.

## The order of a clean shutdown

1. **SIGTERM** arrives.
2. Readiness answers 503, and you **wait some seconds**, because the load balancer needs time to notice.
3. `server.close()`: accept no new connections, finish the running requests.
4. Workers finish their current job. WebSockets get a close message.
5. Close database and Redis, **last**, because the requests in step 3 still needed them.
6. A **deadline**: if something hangs, exit anyway before SIGKILL comes.

```ts file=shutdown.ts
import { createServer } from "node:http";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import type { AddressInfo } from "node:net";

let shuttingDown = false;
const server = createServer(async (req, res) => {
  if (req.url === "/readyz") { res.statusCode = shuttingDown ? 503 : 200; res.end(); return; }
  await sleep(100); // a slow request
  res.end("finished properly");
});
server.listen(0);
await once(server, "listening");
const base = `http://localhost:${(server.address() as AddressInfo).port}`;

async function shutdown() {
  shuttingDown = true;
  console.log("readyz during drain:", (await fetch(`${base}/readyz`)).status);
  await sleep(20); // in production about 5 seconds: the load balancer looks elsewhere
  const closed = new Promise<void>((resolve) => server.close(() => resolve()));
  server.closeIdleConnections(); // keep-alive connections without a request
  await closed;
  console.log("all requests finished, now close the database pool");
}

const slowRequest = fetch(base).then((r) => r.text()); // in progress...
await sleep(20);
const stopping = shutdown(); // ...when the signal comes
console.log("the slow request:", await slowRequest);
await stopping;
await fetch(base).catch(() => console.log("new requests: refused"));
```
```text output="node shutdown.ts"
readyz during drain: 503
the slow request: finished properly
all requests finished, now close the database pool
new requests: refused
```

## Traps

- **npm as process 1.** `CMD ["npm", "start"]` in Docker does not pass signals reliably. Write `CMD ["node", "app.ts"]`.
- **Time limits must fit.** Your deadline (25 s) must be shorter than the grace period of the platform (30 s by default in Kubernetes).
- **Keep-alive connections** keep `server.close()` waiting. Call `closeIdleConnections()`.
- **Readiness that is too strict.** If *all* instances report "not ready" because an optional system is down, nobody serves anything. TicketRush needs the database, but works without Redis.

## Crashes

On `uncaughtException`: log, try the same shutdown with a short deadline, and exit with code 1. The orchestrator starts a new process. Do not continue in an unknown state.

## In TicketRush
[`server.ts`](../../../app/src/server.ts) lists the steps in order, [`shutdown.ts`](../../../app/src/lib/shutdown.ts) runs them with a deadline. Try it: `npm start`, then press Ctrl+C.

## Interview questions

### Liveness versus readiness?
Liveness: is the process healthy or should it be restarted? Readiness: can it take traffic right now? During startup, shutdown or a lost database connection it is alive but not ready.

### Describe a graceful shutdown.
On SIGTERM, I fail readiness and wait until the load balancer reacts. Then I stop accepting connections, finish running requests and jobs, close pools, and exit with 0. A deadline makes sure it ends before SIGKILL.

### Why wait before server.close()?
Removing the instance from the load balancer takes a moment. If I close immediately, requests that are still being sent here get "connection refused".

### What is a rolling deployment?
Instances are replaced a few at a time. New ones receive traffic only when they are ready. Old and new versions run together for a while, so database and message formats must be compatible.

## Exercises

### Find the mistake
```ts
process.on("SIGTERM", async () => { await pool.end(); server.close(); });
```
<details>
<summary>Show the answer</summary>

The pool is closed first, so all running requests fail. The order must be reversed, and there is no wait for `close`, no readiness change, and no deadline.

</details>

## One-liners
- **Probes**: "Liveness restarts, readiness redirects."
- **Order**: "Stop new work, finish old work, then close connections."
- **Deadline**: "Shut down gracefully, but not forever."

## Read more
- [Kubernetes: Probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/)
