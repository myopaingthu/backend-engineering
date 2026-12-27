---
title: "Background jobs with BullMQ"
summary: "Answer the user now, do the slow work later, and survive crashes on the way."
minutes: 40
asked: often
needs: redis
---

# 5.5 Background jobs with BullMQ

In a restaurant, the waiter writes your order on a note and hangs it in the kitchen. You are not asked to stand at the stove. If one cook goes home, another takes the next note. A **job queue** is that rail of notes.

```text
API (producer)  --add job-->  Redis  <--take job--  Worker (consumer), one or many
   answers in 5 ms                                    sends the email in 2 s
```

Use a queue when work is **slow** (PDF, video, report), **unreliable** (email, third-party API), **bursty** (10,000 messages at once), or must **not be lost** when the process restarts. An `await` in the request, or an unawaited promise, gives you none of that.

## The three parts

```ts file=basics.ts
import { Queue, QueueEvents, Worker } from "bullmq";
import { Redis } from "ioredis";

// Workers wait on Redis for a long time, so BullMQ requires maxRetriesPerRequest: null
const connection = new Redis(process.env.REDIS_URL!, { maxRetriesPerRequest: null });
type EmailJob = { to: string };

const queue = new Queue<EmailJob>("lesson-emails", { connection });
await queue.obliterate({ force: true });

const worker = new Worker<EmailJob>("lesson-emails", async (job) => {
  console.log(`  worker: sending to ${job.data.to} (attempt ${job.attemptsMade + 1})`);
  if (job.data.to === "bob@x.dev" && job.attemptsMade < 2) throw new Error("mail server busy");
  return "delivered";
}, { connection, concurrency: 5 }); // up to 5 jobs at the same time

const events = new QueueEvents("lesson-emails", { connection });
await events.waitUntilReady();

const ada = await queue.add("welcome", { to: "ada@x.dev" });
console.log("ada:", await ada.waitUntilFinished(events));

const bob = await queue.add("welcome", { to: "bob@x.dev" }, {
  attempts: 3, // try up to three times
  backoff: { type: "exponential", delay: 20 }, // wait 20 ms, then 40 ms
});
console.log("bob:", await bob.waitUntilFinished(events));

await worker.close(); // finishes running jobs first
await events.close(); await queue.close(); connection.disconnect();
```
```text output="node basics.ts"
  worker: sending to ada@x.dev (attempt 1)
ada: delivered
  worker: sending to bob@x.dev (attempt 1)
  worker: sending to bob@x.dev (attempt 2)
  worker: sending to bob@x.dev (attempt 3)
bob: delivered
```

`waitUntilFinished` is for this demo. An API should not wait: it answers `202 Accepted` at once.

## Retries with backoff

If a mail server is overloaded, asking again immediately makes it worse. **Exponential backoff** waits 1 s, 2 s, 4 s, 8 s. **Jitter** adds randomness, so that a thousand failed jobs do not all return in the same second.

Some errors will never succeed, such as an invalid address. Stop immediately with `throw new UnrecoverableError("invalid address")`.

## At least once: the rule you must design for

Imagine a worker sends the email, and then the power fails before it can report "done". BullMQ sees that the job was never finished, and gives it to another worker. The email is sent **twice**.

No queue can prevent this. The guarantee is **at least once**. So each handler must be **idempotent**: running it twice has the same effect as once.

```ts file=idempotent.ts
import { Queue, Worker, QueueEvents } from "bullmq";
import { Redis } from "ioredis";
const connection = new Redis(process.env.REDIS_URL!, { maxRetriesPerRequest: null });
const queue = new Queue<{ bookingId: string }>("lesson-tickets", { connection });
await queue.obliterate({ force: true });
await connection.del("sent:b1");

let emails = 0;
const worker = new Worker<{ bookingId: string }>("lesson-tickets", async (job) => {
  // Protection in the handler: only the first one gets the key
  const first = await connection.set(`sent:${job.data.bookingId}`, "1", "EX", 86_400, "NX");
  if (!first) return "already sent";
  emails++;
  return "sent";
}, { connection });
const events = new QueueEvents("lesson-tickets", { connection });
await events.waitUntilReady();

const first = await queue.add("ticket", { bookingId: "b1" });
const duplicate = await queue.add("ticket", { bookingId: "b1" }); // the same work arrives again
console.log(await first.waitUntilFinished(events), "/", await duplicate.waitUntilFinished(events), "| emails:", emails);

// Protection at the door: a second job with the same jobId is not added
await queue.pause();
await queue.add("ticket", { bookingId: "b2" }, { jobId: "ticket-b2" });
await queue.add("ticket", { bookingId: "b2" }, { jobId: "ticket-b2" });
console.log("waiting jobs:", await queue.getWaitingCount());

await worker.close(); await events.close(); await queue.close(); connection.disconnect();
```
```text output="node idempotent.ts"
sent / already sent | emails: 1
waiting jobs: 1
```

To be honest about this example: if the worker dies between taking the key and sending, the email is never sent. For money, use the database or the partner's idempotency key instead. Lesson 6.1 goes deeper.

## Small rules with large effects

- Put **ids into jobs, not entire objects**. The data may change before the job runs, and Redis is expensive memory.
- Run workers in their **own process**. CPU-heavy jobs then cannot slow down the API.
- Set `removeOnComplete`. Otherwise finished jobs fill Redis.
- Use Redis with `noeviction` (lesson 5.2).
- In version 6, BullMQ removed the old `repeat` option (use job schedulers, lesson 5.7), and you install `ioredis` yourself.

## In TicketRush
[Queues](../../../app/src/queues.ts) and the [worker](../../../app/src/worker.ts): domain events, expiring holds, and emails.

## Interview questions

### Why use a queue and not just a promise in the background?
A promise dies with the process, has no retries, and no limit. A queue stores the job, retries with backoff, controls concurrency, smooths peaks, and lets me scale workers separately.

### What does at-least-once delivery mean for your code?
A job can run more than once, for example when a worker crashes before confirming. So handlers must be idempotent: a unique key in the database, a state check, or the provider's idempotency key.

### How does BullMQ notice that a worker died?
A worker holds a lock on its job and renews it regularly. If the renewal stops, the job is marked as *stalled* and goes back to waiting. A blocked event loop has the same effect, so CPU-heavy jobs belong in a sandboxed process or a worker thread.

### How do you handle a job that always fails?
Limited attempts with backoff, then it stays in the failed set, which serves as a dead-letter queue. I get an alert, look at the reason, fix it, and retry.

### How do you scale workers?
More concurrency for I/O jobs, more processes for CPU jobs. I watch the waiting time of the oldest job, not only the queue length, and scale on that.

## Exercises

### Welcome email
A signup endpoint does `await sendEmail(user)`. List three problems, and describe the fix.
<details>
<summary>Show the answer</summary>

The user waits for the mail server. If it fails, signup fails or the email is lost. If the process restarts, it is lost as well. Fix: save the user, add a job with the user id (even better: through an outbox), and answer 201. The worker loads the user, sends, and retries.

</details>

## One-liners
- **Queue**: "Accept fast, work later, survive crashes."
- **At least once**: "Every job can run twice, so every handler is idempotent."
- **Backoff**: "Exponential with jitter, so retries do not become an attack."
- **Payload**: "Ids in the job, data in the database."

## Read more
- [BullMQ documentation](https://docs.bullmq.io/)
