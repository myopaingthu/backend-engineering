---
title: "Scaling: from one server to many"
summary: "Load balancers, replicas, sharding and the CAP theorem, in the order you will need them."
minutes: 35
asked: often
level: advanced
---

# 6.9 Scaling: from one server to many

**Vertical scaling**: a bigger machine. Simple, and surprisingly far-reaching, but it has an end. **Horizontal scaling**: more machines. No fixed end, but your application must be ready for it.

## Step 0: is it slow or is it small?

One missing index can cost more than ten servers can give. Measure first (lesson 3.9). The usual order of cheap wins:

1. indexes and N+1 queries
2. connection pool settings
3. caching hot reads
4. moving slow work to a queue
5. *then* more instances

## Step 1: stateless application servers

If instances remember nothing between requests, any of them can serve any user, and you can add or remove them freely. So move state out:

| State | Goes to |
| --- | --- |
| sessions, rate limit counters | Redis |
| uploaded files | object storage |
| scheduled jobs | queue or platform |
| WebSocket messages | Redis pub/sub between instances |

A **load balancer** in front spreads the requests: *round robin* (in turn), *least connections* (to the least busy), or by hash. It checks readiness and skips sick instances.

## Step 2: the database

It is nearly always the next bottleneck, because it cannot be copied so easily.

**Read replicas.** Copies that follow the primary. Writes go to the primary, reads can go to replicas. The trap is **replication lag**: a user changes their name, the next page reads from a replica, and the old name is there. Solution: for some seconds after a write, read *your own* data from the primary (**read your own writes**).

**Partitioning.** One large table is split into parts inside the same server, for example one per month. Old months can be dropped in an instant.

**Sharding.** The data is spread over several servers by a **shard key**. This is the last step, because it makes everything harder: joins and transactions across shards, unique ids, moving data. The key decides everything. `customer_id` is good if queries are always for one customer. A bad key creates a **hot shard** that gets all the load.

With the simple formula `hash(key) % n`, nearly all data moves when `n` changes. **Consistent hashing** moves only a small part:

```ts file=consistent-hashing.ts
import { createHash } from "node:crypto";
const hash = (s: string) => createHash("md5").update(s).digest().readUInt32BE(0);
const keys = Array.from({ length: 10_000 }, (_, i) => `user-${i}`);

const modulo = (nodes: number) => keys.map((k) => hash(k) % nodes);

// Put each server at many points of a ring. A key belongs to the next point clockwise
function ring(nodes: number) {
  const points = Array.from({ length: nodes }, (_, node) =>
    Array.from({ length: 200 }, (_, i) => ({ at: hash(`node-${node}-point-${i}`), node }))).flat().sort((a, b) => a.at - b.at);
  return keys.map((k) => (points.find((p) => p.at >= hash(k)) ?? points[0]!).node);
}
const moved = (a: number[], b: number[]) => `${Math.round(a.filter((n, i) => n !== b[i]).length / keys.length * 100)}% of keys move`;
console.log("4 -> 5 servers, hash % n:          ", moved(modulo(4), modulo(5)));
console.log("4 -> 5 servers, consistent hashing:", moved(ring(4), ring(5)));
```
```text output="node consistent-hashing.ts"
4 -> 5 servers, hash % n:           80% of keys move
4 -> 5 servers, consistent hashing: 20% of keys move
```

The ideal is 20%: a fifth server should take one fifth.

## The CAP theorem without myths

A distributed database has copies on several machines. Now the network between them breaks (**P**, partition). A write arrives on one side. You have two options:

- **CP**: refuse, because the other side cannot be informed. Always consistent, not always available. For money and stock.
- **AP**: accept, and reconcile later. Always available, sometimes contradictory. For likes, carts, view counts.

You cannot choose "no P", because networks do break. So CAP is a decision for *the moment of a failure*. **PACELC** adds: *else*, in normal operation, you still choose between latency and consistency.

**Strong consistency**: after a write, everyone sees the new value. **Eventual consistency**: all copies agree *after some time*.

## Numbers for estimates

| Operation | Roughly |
| --- | --- |
| memory access | 100 ns |
| Redis in the same data centre | 0.5 ms |
| SSD read | 0.1 ms |
| indexed database query | 1 to 5 ms |
| network inside a data centre | 0.5 ms |
| Bangkok to Frankfurt and back | about 180 ms |

And: one day has about 86,400 seconds, so **1 million requests per day is only about 12 per second** on average (peaks may be 5 to 10 times higher).

## Interview questions

### How would you scale an API that gets slow?
Measure first. Fix queries and indexes, add caching, move slow work to a queue. Then run stateless instances behind a load balancer. If the database is the limit, a larger machine, read replicas, partitioning, and sharding last.

### What does stateless mean?
The process keeps nothing between requests that another instance would need. Sessions, files and counters live in shared systems. So any instance can serve any request and be replaced at any time.

### What is replication lag and how do you handle it?
Replicas are slightly behind the primary. I read data that a user has just changed from the primary for a short time, and use replicas for lists, searches and reports.

### Explain CAP.
When the network splits, a distributed system must choose: refuse some requests to stay consistent, or answer and risk contradictions. Partition tolerance is not optional. I decide per use case: stock is CP, view counts are AP.

### How do you choose a shard key?
It should appear in almost every query, spread load evenly, and keep data together that is used together. Tenant or customer id is a common choice. I check for very large customers, which would create hot shards.

### Sticky sessions?
The load balancer sends a user always to the same instance. It hides state in the process, makes load uneven, and loses sessions when the instance stops. I prefer shared state in Redis.

## Exercises

### Estimate
A ticket shop expects 200,000 visitors in the first 10 minutes of a sale. Each opens 5 pages. How many requests per second? What do you do about it?
<details>
<summary>Show the answer</summary>

1,000,000 / 600 s is about 1,700 per second on average, with a peak of perhaps 5,000 in the first minute. Event pages come from a CDN or cache. The booking endpoint is protected with a waiting room or a queue, because the row of one event in the database can only be changed one transaction at a time.

</details>

## One-liners
- **First**: "An index is cheaper than ten servers."
- **Stateless**: "Any instance can serve any request."
- **Replicas**: "They scale reads, and lag is their price."
- **CAP**: "When the network breaks, choose: refuse or disagree."
- **Estimate**: "A million requests a day is twelve per second."

## Read more
- [The System Design Primer](https://github.com/donnemartin/system-design-primer)
