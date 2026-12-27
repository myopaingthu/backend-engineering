---
title: "Queues in production"
summary: "Priorities, rate limits, flows, dead letters, monitoring, and how BullMQ compares with the alternatives."
minutes: 30
asked: sometimes
needs: redis
level: advanced
---

# 5.6 Queues in production

The basics send an email. Real systems need more control.

## Delay, priority, rate limit

```ts file=control.ts
import { Queue, Worker, QueueEvents } from "bullmq";
import { Redis } from "ioredis";
const connection = new Redis(process.env.REDIS_URL!, { maxRetriesPerRequest: null });
const queue = new Queue<{ n: string }>("lesson-control", { connection });
await queue.obliterate({ force: true });

// Add first, then start the worker, so that the order is visible
await queue.add("job", { n: "normal" }, { priority: 10 });
await queue.add("job", { n: "urgent" }, { priority: 1 }); // a smaller number goes first
await queue.add("job", { n: "later" }, { delay: 300 });

const order: string[] = [];
const events = new QueueEvents("lesson-control", { connection });
await events.waitUntilReady();
const worker = new Worker<{ n: string }>("lesson-control", async (job) => { order.push(job.data.n); }, {
  connection,
  limiter: { max: 100, duration: 1000 }, // never more than 100 jobs per second, over ALL workers
});
while (order.length < 3) await new Promise((r) => setTimeout(r, 20));
console.log(order);
await worker.close(); await events.close(); await queue.close(); connection.disconnect();
```
```text output="node control.ts"
[ 'urgent', 'normal', 'later' ]
```

The limiter is how you respect a partner that allows 100 calls per second, no matter how many workers you run.

Delayed jobs are perfect for "cancel the hold after 5 minutes" or "remind the user tomorrow".

## Flows: jobs that wait for other jobs

A report needs three parts, and then a merge. In a **flow**, the parent runs only after all its children are done.

```ts file=flow.ts
import { FlowProducer, Queue, QueueEvents, Worker } from "bullmq";
import { Redis } from "ioredis";
const connection = new Redis(process.env.REDIS_URL!, { maxRetriesPerRequest: null });
const queue = new Queue("lesson-flow", { connection });
await queue.obliterate({ force: true });

const worker = new Worker("lesson-flow", async (job) => {
  if (job.name === "count") return job.data.city.length * 100;
  const parts = Object.values(await job.getChildrenValues<number>());
  return parts.reduce((a, b) => a + b, 0);
}, { connection, concurrency: 3 });
const events = new QueueEvents("lesson-flow", { connection });
await events.waitUntilReady();

const flow = new FlowProducer({ connection });
const { job } = await flow.add({
  name: "merge", queueName: "lesson-flow",
  children: ["Bangkok", "Yangon", "Tokyo"].map((city) => ({ name: "count", queueName: "lesson-flow", data: { city } })),
});
console.log("total:", await job.waitUntilFinished(events));
await worker.close(); await events.close(); await flow.close(); await queue.close(); connection.disconnect();
```
```text output="node flow.ts"
total: 1800
```

If you have long workflows with many steps, waiting for days, and undo steps, look at **Temporal** or similar workflow engines.

## Dead letters

After the last attempt, a job lands in the *failed* set. Do not delete it: it is your **dead-letter queue** (DLQ). Three things make it useful:

1. **An alert** when it grows. A DLQ nobody reads is a trash can.
2. **Enough information** in the error to understand it.
3. **A way to replay**: `await job.retry()` after the fix.

A **poison message** is a job that crashes the worker itself, again and again. A limited number of attempts stops the loop.

## What to monitor

| Metric | Question it answers |
| --- | --- |
| age of the oldest waiting job | do users have to wait? The most important one |
| waiting and active counts | are we keeping up? |
| failure rate | is something broken? |
| duration per job type | is something getting slower? |

Dashboards: **Bull Board** (free, embed it in your app, behind a login), **Taskforce.sh**.

## BullMQ and its alternatives

| | Needs | Strong at | Weak at |
| --- | --- | --- | --- |
| **BullMQ** | Redis | features, speed, Node tools | Redis memory, mostly for Node |
| **pg-boss** | PostgreSQL | a job in the same transaction as the data | very high rates |
| **SQS** | AWS | no servers to run, nearly unlimited | few features, polling |
| **RabbitMQ** | a broker | routing between services in many languages | operations |
| **Temporal** | a cluster | long workflows with state | complexity |

Rule: jobs *within one application* → BullMQ or pg-boss. Messages *between applications* → a broker (lesson 6.5).

## Deploying workers

On SIGTERM, call `await worker.close()`. It takes no new jobs and waits for the running ones. Give the container enough time before SIGKILL. A job that is killed anyway will be picked up again as stalled, which is fine, because your handlers are idempotent.

During a deployment, old and new workers run together, and old jobs are still in the queue. So changes to the job data must be compatible with both, exactly like database migrations.

## Interview questions

### How do you respect a third party's rate limit with several workers?
With a limiter on the queue, which counts in Redis across all workers, plus backoff on 429 that honours `Retry-After`.

### What is a dead-letter queue?
The place for messages that failed all attempts. It keeps bad messages from blocking the rest, and lets people inspect and replay them.

### How do you guarantee the order of jobs?
Mostly I avoid needing it. With one worker and concurrency 1, the order is kept, but slow, and a retry can still change it. Better: order per key, for example one partition per customer in Kafka, or handlers that check a version number and ignore old updates.

### The queue grows and workers do not keep up. What do you do?
Look at the age of the oldest job, and find out if more work arrives or if jobs are slower. Then more concurrency for I/O, more processes for CPU, batching, or separate queues, so that slow jobs do not block urgent ones. If the database is the limit, more workers make it worse.

### When would you choose pg-boss over BullMQ?
When I already have PostgreSQL, no Redis, and moderate volume. The job is written in the same transaction as the data, so I need no outbox.

## Exercises

### Separate queues
Emails (fast, 10 per second), video conversion (5 minutes each), password reset emails (urgent). How many queues and workers?
<details>
<summary>Show the answer</summary>

Three queues. Video gets its own machines with concurrency 1 to 2 per core. Password resets get their own queue, so that a newsletter with 100,000 emails never delays them. Priorities within a queue would also work, but separate queues can be scaled and paused separately.

</details>

## One-liners
- **Key metric**: "Age of the oldest waiting job."
- **DLQ**: "A dead-letter queue without an alert is a trash can."
- **Isolation**: "Slow work and urgent work never share a queue."
- **Compatibility**: "Jobs written by the old version are read by the new one."

## Read more
- [BullMQ: Going to production](https://docs.bullmq.io/guide/going-to-production)
