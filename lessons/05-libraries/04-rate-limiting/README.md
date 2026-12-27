---
title: Rate limiting
summary: Four algorithms, one Redis script, and the details that decide whether attackers get around it.
minutes: 35
asked: often
needs: redis
---
A rate limit says: at most N requests per period per client. It protects against password guessing, runaway scripts, scraping, and one customer using everything. A request over the limit gets **429 Too Many Requests** and a `Retry-After` header.

## Four algorithms

Think of a night club.

- **Fixed window**: "100 guests per hour, counting restarts on the hour." Simple. But 100 may arrive at 21:59 and 100 more at 22:01: 200 in two minutes. This is the **boundary burst**.
- **Sliding window log**: remember the exact time of each entry and count the last 60 minutes. Exact, but needs memory for every entry.
- **Sliding window counter**: mixes the current and the previous window by proportion. Nearly exact, two numbers per client.
- **Token bucket**: a bucket holds 10 tokens and gets 1 new token per second. Each request takes one. Short bursts are fine, and the long-term rate is limited. The favourite for public APIs.

<!-- widget: rate-limit -->

```ts file=algorithms.ts
type Limiter = (now: number) => boolean;

function fixedWindow(limit: number, windowMs: number): Limiter {
  let window = -1, count = 0;
  return (now) => {
    const current = Math.floor(now / windowMs);
    if (current !== window) { window = current; count = 0; }
    return ++count <= limit;
  };
}
function slidingLog(limit: number, windowMs: number): Limiter {
  let log: number[] = [];
  return (now) => {
    log = log.filter((t) => t > now - windowMs);
    if (log.length >= limit) return false;
    log.push(now);
    return true;
  };
}
function tokenBucket(capacity: number, perSecond: number): Limiter {
  let tokens = capacity, last = 0;
  return (now) => {
    tokens = Math.min(capacity, tokens + ((now - last) / 1000) * perSecond); // refill for the time passed
    last = now;
    if (tokens < 1) return false;
    tokens--;
    return true;
  };
}
// Limit: 3 per 10 seconds. Three requests just before the window ends, three just after
const times = [9000, 9500, 9800, 10_100, 10_200, 10_300];
const show = (l: Limiter) => times.map((t) => (l(t) ? "yes" : "no ")).join(" ");
console.log("fixed window ", show(fixedWindow(3, 10_000)), " <- 6 in 1.3 seconds!");
console.log("sliding log  ", show(slidingLog(3, 10_000)));
console.log("token bucket ", show(tokenBucket(3, 0.3)));
```
```text output="node algorithms.ts"
fixed window  yes yes yes yes yes yes  <- 6 in 1.3 seconds!
sliding log   yes yes yes no  no  no
token bucket  yes yes yes no  no  no
```

## Several servers: count in Redis

With four instances that each count in their own memory, a client gets four times the limit. Count in one shared place, and count **atomically**. Lesson 5.2 showed that "GET, check, SET" lets far too many through.

```ts file=with-library.ts
import { Redis } from "ioredis";
import { RateLimiterMemory, RateLimiterRedis, RateLimiterRes } from "rate-limiter-flexible";

const redis = new Redis(process.env.REDIS_URL!);
await redis.flushdb();
const limiter = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: "login",
  points: 5, // attempts
  duration: 60, // seconds
  blockDuration: 300, // after that: five minutes of nothing
  insuranceLimiter: new RateLimiterMemory({ points: 5, duration: 60 }), // if Redis is down
});

const results = await Promise.all(Array.from({ length: 8 }, () =>
  limiter.consume("ada@x.dev").then(
    (r) => `ok, ${r.remainingPoints} left`,
    (r: RateLimiterRes) => `429, retry after ${Math.ceil(r.msBeforeNext / 1000)}s`)));
console.log(results);
await redis.quit();
```
```text output="node with-library.ts"
[
  'ok, 4 left',
  'ok, 3 left',
  'ok, 2 left',
  'ok, 1 left',
  'ok, 0 left',
  '429, retry after 300s',
  '429, retry after 60s',
  '429, retry after 60s'
]
```

## Which library?

| Library | Choose it for |
| --- | --- |
| **rate-limiter-flexible** | any framework, Redis/PostgreSQL/memory, block times, fallback |
| **express-rate-limit** | the quickest start with Express |
| **@fastify/rate-limit**, **@nestjs/throttler** | those frameworks |
| **Nginx, Cloudflare, API gateway** | stopping floods before they reach Node |

Use both: the edge against large attacks, the app for rules that need knowledge, such as "5 logins per account" or "1000 requests per API key on the free plan".

## Who is "one client"?

- Logged in: the user id or API key.
- Anonymous: the IP address. Whole offices share one, so be generous.
- **Login: IP *and* account.** An attacker with 10,000 IPs tries each only once, and the limit per account stops that.

> [!WARNING]
> Behind a proxy, `req.ip` is the proxy's address, and the real one is in `X-Forwarded-For`. But clients can *send that header themselves*. With `app.set("trust proxy", true)`, an attacker writes a new address in each request and is never limited. Set the exact **number of proxies** in front of you, for example `app.set("trust proxy", 1)`.

## When Redis is down

**Fail open** (let everyone in) keeps the service running. **Fail closed** (refuse everyone) keeps it safe. For normal reads, open is fine. For logins, use a fallback limiter in memory, as above.

## In TicketRush
[`rateLimit.ts`](../../../app/src/middleware/rateLimit.ts): a general limit per user or IP, and a stricter one for logins.

## Interview questions

### Compare fixed window and token bucket.
Fixed window counts per time slot: one counter, simple, but allows double the limit around the boundary. Token bucket refills continuously and allows short bursts up to its capacity while keeping the average rate.

### How do you build a distributed rate limiter?
A shared counter in Redis, changed atomically with `INCR` plus expiry in a Lua script, or a token bucket in Lua. The key is the user or API key. I decide what happens when Redis is unavailable, and return 429 with `Retry-After`.

### How do you protect a login endpoint?
Limits per IP and per account, growing delays, a slow password hash, the same error for all failures, alerts on unusual patterns, and MFA. I avoid locking accounts for long, because that lets attackers lock out real users.

### Rate limiting versus throttling versus load shedding?
Rate limiting refuses requests above a client's quota. Throttling slows them down. Load shedding refuses requests from anyone because the *server* is overloaded, usually with 503.

### What should a client do with a 429?
Wait for the time in `Retry-After`. Without it, retry with exponential backoff and jitter, and only requests that are safe to repeat.

## Exercises

### Token bucket in Redis
Write the Lua script. Store `tokens` and `ts` in a hash.
<details>
<summary>Show the answer</summary>

```lua
local cap, rate, now = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3])
local b = redis.call('HMGET', KEYS[1], 'tokens', 'ts')
local tokens, ts = tonumber(b[1]) or cap, tonumber(b[2]) or now
tokens = math.min(cap, tokens + (now - ts) / 1000 * rate)
local ok = tokens >= 1
if ok then tokens = tokens - 1 end
redis.call('HSET', KEYS[1], 'tokens', tokens, 'ts', now)
redis.call('PEXPIRE', KEYS[1], math.ceil(cap / rate * 1000))
return ok and 1 or 0
```

</details>

## One-liners
- **Purpose**: "Rate limiting protects from abuse and answers 429 with Retry-After."
- **Fixed window**: "Allows double the limit at the boundary."
- **Token bucket**: "Bursts up to the capacity, then a steady rate."
- **Distributed**: "One atomic counter in Redis, never GET then SET."
- **Login**: "Limit by IP and by account."

## Read more
- [Stripe: Scaling your API with rate limiters](https://stripe.com/blog/rate-limiters)
- [Express behind proxies](https://expressjs.com/en/guide/behind-proxies.html)
