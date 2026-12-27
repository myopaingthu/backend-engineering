---
title: "Redis essentials"
summary: "The data structures, atomic operations, pub/sub, and what happens when memory is full."
minutes: 30
asked: often
needs: redis
---

# 5.2 Redis essentials

Redis is a server that keeps data **in memory**. That makes it very fast: well under a millisecond per command. Imagine PostgreSQL as the archive in the basement, safe and complete, and Redis as the whiteboard on the wall, small and quick.

It runs commands **one at a time**. So a single command is always *atomic*: nobody can interfere in the middle.

## The structures and their jobs

```ts file=structures.ts
import { Redis } from "ioredis";
const redis = new Redis(process.env.REDIS_URL!);
await redis.flushdb();

// String: cache entries, counters, flags
await redis.set("event:42", JSON.stringify({ name: "Jazz" }), "EX", 60); // expires in 60 s
console.log("string:", JSON.parse((await redis.get("event:42"))!).name, "| seconds left:", await redis.ttl("event:42"));
console.log("counter:", await redis.incr("visits"), await redis.incr("visits"));

// Hash: one object with fields
await redis.hset("user:1", { name: "Ada", city: "London" });
console.log("hash:", await redis.hget("user:1", "city"));

// Set: unique members
await redis.sadd("online", "ada", "bob", "ada");
console.log("set:", await redis.scard("online"), "members");

// Sorted set: members with a score. Rankings, time windows, delayed jobs
await redis.zadd("top-sellers", 120, "Jazz", 340, "Rock", 95, "Opera");
console.log("sorted set:", await redis.zrevrange("top-sellers", 0, 1, "WITHSCORES"));

// List: a simple queue
await redis.rpush("jobs", "a", "b");
console.log("list:", await redis.lpop("jobs"));
await redis.quit();
```
```text output="node structures.ts"
string: Jazz | seconds left: 60
counter: 1 2
hash: London
set: 2 members
sorted set: [ 'Rock', '340', 'Jazz', '120' ]
list: a
```

There is also the **stream**, an append-only log with consumer groups, a small relative of Kafka. BullMQ uses several of these structures together.

## Round trips and pipelines

Each command travels over the network. A thousand separate `await redis.get()` calls cost a thousand round trips. A **pipeline** sends many commands at once. `MULTI` makes a group atomic.

## When one command is not enough: Lua

"Read, decide, write" is a race in Redis too, just as in SQL. A **Lua script** runs on the server as one atomic step:

```ts file=lua.ts
import { Redis } from "ioredis";
const redis = new Redis(process.env.REDIS_URL!);
await redis.flushdb();

// Wrong: get and set are two steps, and others get in between
async function naive(): Promise<boolean> {
  const n = Number((await redis.get("naive")) ?? 0);
  if (n >= 10) return false;
  await redis.set("naive", n + 1);
  return true;
}
// Right: one atomic script
const script = `
  local n = redis.call('INCR', KEYS[1])
  if n == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[2]) end
  return n <= tonumber(ARGV[1]) and 1 or 0`;
const atomic = async () => (await redis.eval(script, 1, "atomic", 10, 60_000)) === 1;

const allowed = async (fn: () => Promise<boolean>) =>
  (await Promise.all(Array.from({ length: 100 }, fn))).filter(Boolean).length;
console.log("limit 10, naive let through more than 10:", (await allowed(naive)) > 10);
console.log("limit 10, atomic let through:", await allowed(atomic));
await redis.quit();
```
```text output="node lua.ts"
limit 10, naive let through more than 10: true
limit 10, atomic let through: 10
```

## Pub/sub

A subscriber gets messages published to a channel. It is fire and forget: whoever is not connected at that moment **misses the message**. Good for live updates, wrong for jobs. A connection in subscribe mode cannot run other commands, so use a separate one.

## Memory, eviction, persistence

What happens when memory is full? You decide with `maxmemory-policy`:

- `allkeys-lru` or `allkeys-lfu`: throw out old or rarely used keys. Right for a **cache**.
- `noeviction`: refuse writes. Right for **queues** and locks, because losing a job is worse than an error.

These wishes conflict. That is why larger systems run two Redis instances: one for cache, one for BullMQ.

Persistence: **RDB** saves a snapshot now and then. **AOF** logs every write, usually flushed once per second. Even so, treat Redis as a place that can lose the last second.

## Habits

- Give every cache key a **TTL** (expiry time).
- Use clear names: `app:entity:id`, such as `tr:event:42`.
- Never run `KEYS *` in production: it blocks the server while reading all keys. Use `SCAN`.
- Avoid huge values and huge collections. Deleting one blocks everyone, so use `UNLINK`.

**Valkey** is an open source fork of Redis from 2024, compatible with the same clients. Many cloud services offer it.

## Interview questions

### Why is Redis so fast?
Data is in memory, structures are simple and efficient, and one thread executes commands without locks. Usually the network is the slowest part.

### Redis is single-threaded. What follows from that?
Each command is atomic, and a slow command blocks all clients. So I avoid `KEYS`, huge ranges and long Lua scripts. Newer versions use extra threads for network I/O, but commands still run one after another.

### How do you make several Redis operations atomic?
With a Lua script when I must decide something in between. With `MULTI/EXEC` for a fixed group. Or with one command that does it all, such as `INCR` or `SET key value NX EX 10`.

### Which eviction policy do you choose?
For a cache, `allkeys-lru` or `allkeys-lfu`. For queues, locks and sessions, `noeviction`, with an alert on memory usage.

### Pub/sub or streams?
Pub/sub forgets: only connected subscribers receive the message. Streams store messages, support consumer groups, and allow re-reading and acknowledgement. For live updates pub/sub is enough. For work that must not be lost, streams or a queue.

## Exercises

### Leaderboard
Which commands give you "add 10 points to Ada", "top 10" and "Ada's rank"?
<details>
<summary>Show the answer</summary>

A sorted set: `ZINCRBY board 10 ada`, `ZREVRANGE board 0 9 WITHSCORES`, `ZREVRANK board ada` (starts at 0).

</details>

## One-liners
- **Redis**: "A fast in-memory server where each command is atomic."
- **Atomic**: "INCR, SET NX or Lua, never GET and then SET."
- **Eviction**: "LRU for caches, noeviction for queues."
- **KEYS**: "Never KEYS in production, always SCAN."

## Read more
- [Redis data types](https://redis.io/docs/latest/develop/data-types/)
