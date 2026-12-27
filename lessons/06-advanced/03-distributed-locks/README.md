---
title: "Distributed locks"
summary: "Only one server at a time, why locks with expiry can fail, and when you do not need one."
minutes: 25
asked: sometimes
needs: redis,postgres
level: advanced
---

# 6.3 Distributed locks

In one process, a variable can say "somebody is working on this". With five servers, you need a place that all can see: a **distributed lock**.

First ask: **do I need it?** Often, something simpler is safer.

| You want | Better than a lock |
| --- | --- |
| no overselling | atomic `UPDATE ... WHERE available >= n` |
| no duplicates | a unique constraint |
| one worker per row | `FOR UPDATE SKIP LOCKED` |
| a job runs once | `jobId` in BullMQ |

Locks remain useful to avoid doing *expensive work twice*: rebuilding a cache, importing a file, refreshing an API token.

## A lock with Redis

```ts file=redis-lock.ts
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { Redis } from "ioredis";
const redis = new Redis(process.env.REDIS_URL!);
await redis.del("lock:import");

async function acquire(name: string, ttlMs: number): Promise<string | null> {
  const token = randomUUID();
  // NX: only if it does not exist. PX: expires, so a crashed owner cannot block everyone forever
  return (await redis.set(`lock:${name}`, token, "PX", ttlMs, "NX")) === "OK" ? token : null;
}
// Delete only MY lock. Compare and delete must be one step, therefore Lua
const release = (name: string, token: string) =>
  redis.eval("if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0", 1, `lock:${name}`, token);

const results = await Promise.all([1, 2, 3].map(async (server) => {
  const token = await acquire("import", 1_000);
  if (!token) return `server ${server}: someone else is on it`;
  await sleep(20); // the work
  await release("import", token);
  return `server ${server}: did the import`;
}));
console.log(results.filter((r) => r.includes("did")).length, "server worked,", results.filter((r) => r.includes("else")).length, "skipped");

// Why the token matters
const a = (await acquire("import", 30))!; // A works too long...
await sleep(50); // ...and its lock expires
const b = await acquire("import", 1_000); // B gets the lock
console.log("A tries to release B's lock:", await release("import", a), "| B still has it:", (await redis.get("lock:import")) === b);
await redis.quit();
```
```text output="node redis-lock.ts"
1 server worked, 2 skipped
A tries to release B's lock: 0 | B still has it: true
```

## The deep problem

Look at the second half again. A *believed* it had the lock while B already had it. This can always happen: a long garbage collection, a paused virtual machine, or a slow network. **A lock with an expiry time cannot guarantee that only one works at a time.**

- For **efficiency** (avoiding double work): fine. Twice now and then does not hurt.
- For **correctness** (money, stock): not enough. The database must have the last word.

The solution is a **fencing token**: every new lock gets a higher number, and the storage refuses writes with an old number.

```text
A gets the lock, number 33 ...sleeps...
B gets the lock, number 34, writes with 34      -> accepted, the storage remembers 34
A wakes up, writes with 33                      -> refused, 33 < 34
```

A version column (optimistic locking, lesson 4.5) is the same idea.

**Redlock** is an algorithm that takes the lock on several independent Redis servers. It survives the loss of one server, but not the pause problem. The well-known debate between Martin Kleppmann and the author of Redis is about this.

## A lock with PostgreSQL

If you already use PostgreSQL, **advisory locks** need no additional system. The lock belongs to your transaction and disappears when it ends, even if the process crashes.

```ts file=advisory-lock.ts
import pg from "pg";
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3 });

async function nightlyJob(server: number): Promise<string> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query("SELECT pg_try_advisory_xact_lock(hashtext('nightly-report')) AS mine");
    if (!rows[0].mine) return "skipped";
    await client.query("SELECT pg_sleep(0.05)"); // the work
    return "worked";
  } finally {
    await client.query("COMMIT"); // the lock is released here
    client.release();
  }
}
console.log((await Promise.all([1, 2, 3].map(nightlyJob))).sort());
await pool.end();
```
```text output="node advisory-lock.ts"
[ 'skipped', 'skipped', 'worked' ]
```

## In TicketRush
[Migrations](../../../app/src/db/migrate.ts) take an advisory lock, so two servers cannot migrate at once. The booking itself uses **no** lock, only an atomic update.

## Interview questions

### How do you build a lock with Redis?
`SET key token NX PX ttl`. NX makes sure that only one succeeds, the TTL frees it after a crash, and the random token ensures that I only release my own lock, with a Lua script that compares and deletes.

### What can go wrong?
If the owner is paused longer than the TTL, a second one gets the lock and both work. And if Redis fails over to a replica that has not received the lock yet, it is lost. So for correctness I add a fencing token or use database constraints.

### What is a fencing token?
A number that increases with each lock. The protected resource remembers the highest it has seen and refuses lower ones, so a late owner can do no harm.

### Redis lock or PostgreSQL advisory lock?
If the protected data is in PostgreSQL, I use its locks: they are bound to the transaction or connection and need no expiry time. Redis locks are fast and useful across different systems, for avoiding double work.

## Exercises

### Token refresh
Ten servers share one OAuth token for a partner API. When it expires, only one should refresh it. Design it.
<details>
<summary>Show the answer</summary>

Read the token from Redis. If it expires in the next minute, try `SET lock NX PX 10000`. The winner refreshes it and stores the new token. The others keep using the old one, which is still valid for a minute. That is why you refresh early. If two refresh now and then, no harm is done: this is a lock for efficiency.

</details>

## One-liners
- **First question**: "Can a constraint or an atomic update replace the lock?"
- **Redis lock**: "SET NX PX with a random token, released by a script."
- **Limits**: "A lock with a TTL saves work; it does not guarantee correctness."
- **Fencing**: "An increasing number lets the storage refuse late owners."

## Read more
- [Martin Kleppmann: How to do distributed locking](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html)
