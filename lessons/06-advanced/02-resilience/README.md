---
title: Timeouts, retries and circuit breakers
summary: How one slow partner brings down your entire system, and four patterns that stop it.
minutes: 35
asked: often
---
Your API calls a payment provider that normally answers in 100 ms. Today it takes 30 seconds. Every request now waits 30 seconds. Connections and memory pile up. Soon even pages that have nothing to do with payments stop working. This is a **cascading failure**: one domino pushes the next.

A slow dependency is more dangerous than a dead one. A dead one at least fails quickly.

## 1. Timeouts: always

Every network call needs a limit. Choose it from data: if 99% of calls finish within 400 ms, one second is a good timeout. And think in total budgets. If your user waits 3 seconds at most, you cannot make three attempts with 2 seconds each.

## 2. Retries: with care

Short problems, such as a lost packet or a restarting server, disappear with a second attempt. But thoughtless retries make a bad situation worse.

- **Only temporary errors**: network errors, 429, 502, 503, 504. Never 400 or 404, because they will not change.
- **Only idempotent operations**, or with an idempotency key.
- **Exponential backoff with jitter**, and few attempts (2 or 3).
- **At one level only.** If the browser, the gateway and the service each try 3 times, one click becomes 27 calls.

```ts file=retry.ts
import { setTimeout as sleep } from "node:timers/promises";

class HttpError extends Error { constructor(readonly status: number) { super(`HTTP ${status}`); } }
const isTemporary = (e: unknown) => e instanceof HttpError ? [429, 502, 503, 504].includes(e.status) : true;

async function retry<T>(fn: (signal: AbortSignal) => Promise<T>, { attempts = 3, baseMs = 20, timeoutMs = 100 } = {}): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn(AbortSignal.timeout(timeoutMs)); // each attempt has its own limit
    } catch (error) {
      if (attempt >= attempts || !isTemporary(error)) throw error;
      const ceiling = baseMs * 2 ** (attempt - 1);
      await sleep(Math.random() * ceiling); // "full jitter": anywhere between 0 and the ceiling
    }
  }
}

let calls = 0;
console.log(await retry(async () => { if (++calls < 3) throw new HttpError(503); return `ok after ${calls} calls`; }));
calls = 0;
await retry(async () => { calls++; throw new HttpError(404); }).catch((e) => console.log(e.message, "after", calls, "call"));
calls = 0;
await retry((signal) => { calls++; return sleep(5_000, "too late", { signal }); }).catch((e) => console.log(e.name, "after", calls, "calls"));
```
```text output="node retry.ts"
node:internal/modules/run_main:123
    triggerUncaughtException(
    ^

./retry.ts:3

class HttpError extends Error { constructor(readonly status: number) { super(`HTTP ${status}`); } }
                                                     ^^^^^^^^^^^^^^
const isTemporary = (e: unknown) => e instanceof HttpError ? [429, 502, 503, 504].includes(e.status) : true;

SyntaxError [ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX]: TypeScript parameter property is not supported in strip-only mode
    at parseTypeScript (node:internal/modules/typescript:63:40)
    at processTypeScriptCode (node:internal/modules/typescript:133:42)
    at stripTypeScriptModuleTypes (node:internal/modules/typescript:163:10)
    at ModuleLoader.<anonymous> (node:internal/modules/esm/translators:660:29)
    at #translate (node:internal/modules/esm/loader:559:20)
    at afterLoad (node:internal/modules/esm/loader:612:29)
    at ModuleLoader.loadAndTranslate (node:internal/modules/esm/loader:617:12)
    at #createModuleJob (node:internal/modules/esm/loader:640:36)
    at #getJobFromResolveResult (node:internal/modules/esm/loader:353:34)
    at ModuleLoader.getModuleJobForImport (node:internal/modules/esm/loader:321:41) {
  code: 'ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX'
}

Node.js v22.24.0
```

## 3. Circuit breaker: stop asking

If the last 20 calls failed, the next will probably fail too. So do not make it. A **circuit breaker** works like the fuse in your house:

```text
CLOSED     normal, calls pass, failures are counted
   | too many failures
OPEN       calls fail immediately, without touching the partner
   | after some seconds
HALF-OPEN  one test call: success -> closed, failure -> open again
```

```ts file=breaker.ts
import CircuitBreaker from "opossum";
import { setTimeout as sleep } from "node:timers/promises";

let healthy = false, realCalls = 0;
const provider = async () => { realCalls++; if (!healthy) throw new Error("provider down"); return "paid"; };

const breaker = new CircuitBreaker(provider, {
  timeout: 500, errorThresholdPercentage: 50, volumeThreshold: 3, resetTimeout: 50,
});
breaker.on("open", () => console.log("  -- circuit OPEN"));
breaker.on("halfOpen", () => console.log("  -- circuit HALF-OPEN"));
breaker.on("close", () => console.log("  -- circuit CLOSED"));

for (let i = 0; i < 6; i++) await breaker.fire().catch((e: Error) => console.log(e.message));
console.log("6 requests, but only", realCalls, "reached the provider");

healthy = true;
await sleep(80);
console.log(await breaker.fire());
```
```text output="node breaker.ts"
provider down
provider down
  -- circuit OPEN
provider down
Breaker is open
Breaker is open
Breaker is open
6 requests, but only 3 reached the provider
  -- circuit HALF-OPEN
  -- circuit CLOSED
paid
```

You win twice: your users get a fast answer, and the partner gets a rest and can recover.

## 4. Bulkhead: separate compartments

A ship has walls inside, so that one hole does not sink it. Give each dependency its own limit: at most 10 payment calls at the same time, 20 searches. If payments hang, they use up only their own 10. In Node: `p-limit`, the `capacity` option of opossum, or separate connection pools.

## What does the user see?

Decide for each dependency:

| Dependency fails | Fallback |
| --- | --- |
| recommendations | leave them out |
| product details | old value from the cache |
| email | queue, later |
| payment | honest message: "try again in a minute", keep the booking held |

This is **graceful degradation**: worse, but working.

## In TicketRush
[`payments.ts`](../../../app/src/lib/payments.ts) puts a breaker with a 3-second timeout around the provider. If it fails, the booking stays held, and the client gets 503.

## Interview questions

### Which errors do you retry?
Temporary ones: connection errors, timeouts, 429, 502, 503 and 504, and only if the operation is idempotent. With exponential backoff, jitter and a small maximum. Other 4xx errors are permanent.

### Why jitter?
If a server fails, all clients fail at the same moment. With equal waiting times, they all return at the same moment too, again and again. Random waiting spreads them out.

### Explain the circuit breaker.
It counts failures of a dependency. Above a threshold it opens, and calls fail immediately. After a pause, it lets a test call through and closes if that works. It protects my resources and gives the other side time to recover.

### Timeout versus circuit breaker?
A timeout limits *one* call. A breaker looks at *many* calls and decides whether to make the next one at all. I need both.

### What is a retry storm?
Retries that multiply the load on a system that is already overloaded. Limits: backoff with jitter, a retry budget (for example at most 10% additional requests), retries at one level only, and circuit breakers.

## Exercises

### Calculate
Timeout 2 s, 3 attempts, backoff 1 s and 2 s. How long can a user wait? Is that ok behind a load balancer with a 5-second limit?
<details>
<summary>Show the answer</summary>

2 + 1 + 2 + 2 + 2 = 9 seconds. The load balancer gives up after 5, while your server works on for nobody. Reduce to 2 attempts with 1.5 s each, or make it a background job.

</details>

## One-liners
- **Slow is worse than down**: "A slow dependency holds my resources hostage."
- **Retry**: "Temporary errors, idempotent operations, backoff with jitter, few attempts."
- **Breaker**: "Stop calling what is broken, test it now and then."
- **Bulkhead**: "Each dependency gets its own limit."

## Read more
- [AWS Builders' Library: Timeouts, retries and backoff with jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/)
