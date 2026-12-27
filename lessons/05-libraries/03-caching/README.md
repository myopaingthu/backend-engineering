---
title: "Caching without stale surprises"
summary: "Cache-aside, expiry, invalidation, and the stampede that brings databases down."
minutes: 40
asked: often
needs: redis
---

# 5.3 Caching without stale surprises

> There are only two hard things in computer science: cache invalidation and naming things. (an old joke by Phil Karlton)

A cache keeps a copy of an answer close by, so you need not work it out again. Everybody can add one. The hard question is: **when is the copy wrong, and who notices?**

## The layers

```text
browser cache -> CDN -> memory of your process (lru-cache) -> Redis -> database's own cache
closest, fastest                                                       slowest, always right
```

## Cache-aside: the standard pattern

1. Look in the cache. Found (**hit**)? Return it.
2. Not found (**miss**)? Ask the database, store the answer with an expiry time, return it.
3. When the data changes: write to the database, then **delete** the cache key.

```ts file=cache-aside.ts
import { Redis } from "ioredis";
const redis = new Redis(process.env.REDIS_URL!);
await redis.flushdb();

const database = new Map([["42", { name: "Jazz", available: 10 }]]);
let dbReads = 0;

async function getEvent(id: string) {
  const key = `event:${id}`;
  const hit = await redis.get(key);
  if (hit) return JSON.parse(hit) as { name: string; available: number };
  dbReads++;
  const event = database.get(id)!;
  await redis.set(key, JSON.stringify(event), "EX", 60);
  return event;
}
async function sell(id: string) {
  database.get(id)!.available--; // 1. change the truth
  await redis.del(`event:${id}`); // 2. throw the copy away
}
for (let i = 0; i < 5; i++) await getEvent("42");
console.log("5 reads,", dbReads, "database read");
await sell("42");
console.log("after a sale:", (await getEvent("42")).available, "| database reads:", dbReads);
await redis.quit();
```
```text output="node cache-aside.ts"
5 reads, 1 database read
after a sale: 9 | database reads: 2
```

**Why delete and not update?** Two updates at the same time can reach the cache in the wrong order, and the old value stays. Deleting is always safe: the next reader loads the truth.

**Why after the write (after COMMIT)?** If you delete first, a reader may load the *old* row and store it again before your change is saved. Even with the right order, a tiny window remains, so the **TTL is your safety net**: whatever goes wrong, it corrects itself after a while.

## The stampede

A popular key expires. In the same second, 500 requests miss. All 500 ask the database the same expensive question. The database slows down, requests pile up, and the site is gone. This is a **cache stampede**, or thundering herd.

```ts file=stampede.ts
let dbCalls = 0;
const slowQuery = async () => { dbCalls++; await new Promise((r) => setTimeout(r, 20)); return "result"; };

const cache = new Map<string, string>();
async function naive(key: string) {
  const hit = cache.get(key);
  if (hit) return hit;
  const value = await slowQuery();
  cache.set(key, value);
  return value;
}
await Promise.all(Array.from({ length: 500 }, () => naive("a")));
console.log("naive:        ", dbCalls, "queries");

// Single flight: the first caller works, all others wait for the same promise
const running = new Map<string, Promise<string>>();
async function singleFlight(key: string) {
  const hit = cache.get(key);
  if (hit) return hit;
  let promise = running.get(key);
  if (!promise) {
    promise = slowQuery().then((v) => { cache.set(key, v); return v; }).finally(() => running.delete(key));
    running.set(key, promise);
  }
  return promise;
}
dbCalls = 0;
await Promise.all(Array.from({ length: 500 }, () => singleFlight("b")));
console.log("single flight:", dbCalls, "query");
```
```text output="node stampede.ts"
naive:         500 queries
single flight: 1 query
```

More protections:

- **Jitter**: add a random 10% to each TTL, so that keys written together do not expire together.
- **Stale-while-revalidate**: return the old value immediately and refresh in the background.
- **A lock in Redis** (`SET NX`), if even one query per instance is too many.

## Two related problems

- **Penetration**: requests for things that do not exist miss every time. Cache "not found" for a short time too.
- **One hot key**: a single key gets most of the traffic. Put a small in-memory cache with a TTL of 1 or 2 seconds in front of Redis.

## In memory or in Redis?

| | lru-cache in the process | Redis |
| --- | --- | --- |
| Speed | nanoseconds | about half a millisecond |
| Shared by all instances | no, each may show something different | yes |
| Survives a restart | no | yes |
| Good for | configuration, tiny hot data | sessions, shared results |

```ts file=lru.ts
import { LRUCache } from "lru-cache";
let loads = 0;
const users = new LRUCache<string, { id: string }>({
  max: 1000, // always set a limit, or it is a memory leak
  ttl: 5_000,
  allowStale: true, // serve the old value while refreshing
  fetchMethod: async (id) => { loads++; return { id }; }, // single flight is built in
});
await Promise.all([users.fetch("1"), users.fetch("1"), users.fetch("1")]);
console.log("3 readers,", loads, "load");
```
```text output="node lru.ts"
3 readers, 1 load
```

Libraries that combine memory and Redis for you: **cache-manager** (used by NestJS), **BentoCache**, **Keyv**.

## What not to cache

Data that must be exact at the moment of a decision: stock when booking, account balance, permissions after a change. TicketRush shows a *cached* number of tickets on the event page, but the booking transaction checks the *real* number in PostgreSQL.

And measure the **hit rate**. Below about 80%, ask whether the cache is worth its complexity.

## In TicketRush
[`cached()`](../../../app/src/lib/cache.ts) has single flight, jitter and a fallback: if Redis is down, it asks the database, because a broken cache must not break the API.

> [!WARNING]
> A real bug found while building this project: the fallback existed, but with Redis stopped, every request hung for more than 8 seconds. By default, ioredis puts commands into an *offline queue* and waits for the reconnect. The fix is in [`redis.ts`](../../../app/src/lib/redis.ts): `enableOfflineQueue: false` and a `commandTimeout`. A fallback you have never tested is a guess, so there is now a [test without Redis](../../../app/test/redis-down.test.ts).

## Interview questions

### Explain cache-aside.
The application checks the cache first. On a miss, it reads the database, stores the result with a TTL, and returns it. On a write, it changes the database and deletes the key. It is simple, and only data that is really read gets cached.

### How do you invalidate a cache?
Delete the key after the transaction commits, and always set a TTL as a safety net. For lists that depend on many rows, I use short TTLs or a version number in the key that I increase on change.

### What is a cache stampede and how do you prevent it?
Many requests miss the same key at once and overload the database. I prevent it with single flight per process, jitter on TTLs, stale-while-revalidate, and a Redis lock for very expensive queries.

### Write-through and write-behind?
Write-through updates the cache together with the database, so reads are warm but writes are slower. Write-behind writes to the cache first and to the database later: fast, but data can be lost. Cache-aside is the usual default.

### What happens to your system when Redis goes down?
It should be slower, not dead. Cache reads have a short timeout and fall back to the database. I also have to know that the database survives the full load, for example through load shedding or a small in-memory cache.

## Exercises

### List invalidation
You cache `events:page:1..50`. A new event is created. Deleting 50 keys is ugly. What else?
<details>
<summary>Show the answer</summary>

Put a version in the key: `events:v{n}:page:1`, with `n` stored in Redis. On change, `INCR` the version. Old pages are never read again and expire by TTL. Or accept a TTL of 10 seconds, as TicketRush does.

</details>

### Find the bug
```ts
const user = await cached(`profile`, 60, () => loadUser(req.user.id));
```
<details>
<summary>Show the answer</summary>

The key does not contain the user id, so everyone sees the first user's profile. This has happened at large companies. The key must contain everything the answer depends on.

</details>

## One-liners
- **Cache-aside**: "Read through the cache, write to the database, then delete the key."
- **Delete, not update**: "Deleting cannot store an old value in the wrong order."
- **Stampede**: "One loads, the others wait for the same promise."
- **TTL**: "Every key has a TTL, because every invalidation has a bug."

## Read more
- [AWS: Caching best practices](https://aws.amazon.com/caching/best-practices/)
