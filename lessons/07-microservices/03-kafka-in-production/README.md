---
title: "Kafka in production: offsets, acks and lag"
summary: "When messages get lost or arrive twice, and the settings that decide it."
minutes: 35
asked: often
needs: kafka
level: advanced
---

# 7.3 Kafka in production: offsets, acks and lag

Kafka is reliable. Lost messages nearly always come from how we use it. Follow one message from the producer to the consumer and see where it can vanish.

## The producer: when is it "written"?

Every partition has a **leader** and copies on other brokers (**replicas**). The setting `acks` says how many must confirm:

| `acks` | Meaning | Risk |
| --- | --- | --- |
| `0` | do not wait | lost if anything goes wrong |
| `1` | the leader has it | lost if the leader dies before copying |
| `all` | all replicas that are in sync have it | the safe choice, with `min.insync.replicas=2` and 3 copies |

If the answer gets lost, the producer sends again. Then the message could be stored twice. An **idempotent producer** numbers its messages, so the broker recognizes the repetition. Turn it on, it is nearly free.

```ts
const producer = kafka.producer({ kafkaJS: { idempotent: true, acks: -1 } }); // -1 means "all"
```

This protects against repetition *by the client library*. If your own code calls `send` twice, there are two messages.

## The consumer: the moment of the commit

The group stores its bookmark by **committing** the offset. Everything depends on *when*:

- Commit first, then work: a crash in between **loses** the message (at most once).
- Work first, then commit: a crash in between **repeats** it (at least once). This is what you want, together with idempotent handlers.

```ts file=crash.ts
import { freshTopic, kafka, until } from "../02-kafka-hands-on/kafka.ts";

const topic = await freshTopic("payments", 1);
const groupId = `billing-${topic}`;
const producer = kafka.producer();
await producer.connect();
await producer.send({ topic, messages: ["invoice 1", "invoice 2", "invoice 3"].map((value) => ({ value })) });

/** Reads until `stopAfter` messages are handled. `crashBeforeCommit` never confirms the last one. */
async function run(name: string, stopAfter: number, crashBeforeCommit: boolean) {
  const consumer = kafka.consumer({ kafkaJS: { groupId, fromBeginning: true, autoCommit: false } });
  await consumer.connect();
  await consumer.subscribe({ topic });
  let handled = 0;
  await consumer.run({
    eachMessage: async ({ partition, message }) => {
      if (handled === stopAfter) return;
      console.log(`${name}: sends ${message.value}`); // the work
      handled++;
      if (crashBeforeCommit && handled === stopAfter) return; // power failure right here
      await consumer.commitOffsets([{ topic, partition, offset: String(Number(message.offset) + 1) }]); // "next, please"
    },
  });
  await until(() => handled === stopAfter);
  await consumer.disconnect();
}
await run("worker 1", 2, true);
console.log("--- worker 1 is gone, worker 2 takes over");
await run("worker 2", 2, false);
await producer.disconnect();
```
```text output="node crash.ts"
worker 1: sends invoice 1
worker 1: sends invoice 2
--- worker 1 is gone, worker 2 takes over
worker 2: sends invoice 2
worker 2: sends invoice 3
```

Invoice 2 was sent twice. That is not a bug in Kafka. It is the guarantee "at least once" doing its job. Lesson 7.5 makes the handler safe.

By default, libraries commit automatically in the background. After `eachMessage` returns normally, the message counts as done. This has a dangerous consequence: **if your handler catches an error and returns, the message is gone.** Returning means "done". To keep it, throw, or put it somewhere safe first.

## Rebalancing

When a member joins or leaves, the partitions are divided again. This is a **rebalance**. If a consumer is too slow, the broker believes it is dead, gives its partition to another, and the message is processed again. In a bad case, this repeats forever: the consumer looks busy, but nothing moves forward.

OrderFlow ran into exactly this. Its retry waits 30 seconds, as long as the session timeout. The solution was to send **heartbeats while waiting**, and a test makes sure it stays that way ([code](https://github.com/myopaingthu/OrderFlow-Integration-Hub/blob/master/libs/kafka/src/kafka-consumer.service.ts), [test](https://github.com/myopaingthu/OrderFlow-Integration-Hub/blob/master/libs/kafka/src/kafka-consumer.service.spec.ts)). That is an excellent story for an interview.

Two limits, two reasons to be removed from the group:

| Setting | Question | Typical |
| --- | --- | --- |
| `session.timeout.ms` | is the process alive? (heartbeats) | 30 to 45 s |
| `max.poll.interval.ms` | is it making progress? (Java and librdkafka clients) | 5 min |

## Lag: the number to watch

**Consumer lag** is the distance between the newest message and the group's bookmark.

```ts file=lag.ts
import { freshTopic, kafka, until } from "../02-kafka-hands-on/kafka.ts";

const topic = await freshTopic("clicks", 1);
const groupId = `report-${topic}`;
const producer = kafka.producer();
await producer.connect();
await producer.send({ topic, messages: Array.from({ length: 50 }, (_, i) => ({ value: String(i) })) });

const consumer = kafka.consumer({ kafkaJS: { groupId, fromBeginning: true, autoCommit: false } });
await consumer.connect();
await consumer.subscribe({ topic });
let handled = 0;
await consumer.run({
  eachMessage: async ({ partition, message }) => {
    if (++handled === 20) await consumer.commitOffsets([{ topic, partition, offset: String(Number(message.offset) + 1) }]);
  },
});
await until(() => handled >= 20);
await consumer.disconnect();

const admin = kafka.admin();
await admin.connect();
const newest = Number((await admin.fetchTopicOffsets(topic))[0]!.high);
const bookmark = Number((await admin.fetchOffsets({ groupId, topics: [topic] }))[0]!.partitions[0]!.offset);
console.log({ newest, bookmark, lag: newest - bookmark });
await admin.disconnect();
await producer.disconnect();
```
```text output="node lag.ts"
{ newest: 50, bookmark: 20, lag: 30 }
```

A lag that goes up and down is normal. A lag that only grows means that you process less than arrives. Alert on growing lag, or better, on the *age* of the oldest unprocessed message.

A consumer can also be dead while its process is alive. OrderFlow listens to the `CRASH` and `STOP` events of the client and reports them in `/health`, so a "healthy" worker that consumes nothing is noticed.

## Checklist

- 3 brokers, 3 copies, `min.insync.replicas=2`, `acks=all`, idempotent producer
- commit after the work, idempotent handlers
- a plan for messages that always fail (lesson 7.6)
- alerts on lag and on dead consumers
- topics created on purpose, with a chosen number of partitions, not automatically

## Interview questions

### How do you make sure that no message is lost?
On the producer side: `acks=all`, several in-sync replicas, retries, idempotence, and an outbox so that the event exists before I send it. On the consumer side: commit only after the work is done, and never swallow an error.

### What is the difference between at-least-once and at-most-once in Kafka?
It is the order of work and commit. Work first gives at least once, commit first gives at most once.

### Does Kafka support exactly-once?
Within Kafka, yes: transactions let me read, process and write to other topics atomically. As soon as a database or an email is involved, I need at-least-once delivery and an idempotent consumer.

### What causes rebalances, and why are they a problem?
Members join, leave, crash, or are too slow. Work pauses and messages may be repeated. I keep processing short, send heartbeats during long waits, shut down cleanly, and use cooperative rebalancing.

### Consumer lag grows. What do you do?
Find out if more arrives or if processing is slower. Then optimize the handler or process in batches, add consumers up to the number of partitions, and add partitions if needed. I also check the database, because more consumers make an overloaded database worse.

### A consumer returns early from its handler. Is the message processed again?
No. Returning without an error counts as success, and the offset is committed. To get it again, the handler has to throw.

## Exercises

### Find the lost message
```ts
await consumer.run({ eachMessage: async ({ message }) => {
  const locked = await redis.set(`lock:${message.key}`, "1", "EX", 30, "NX");
  if (!locked) { logger.warn("someone else is working on it"); return; }
  await process(message);
}});
```
<details>
<summary>Show the answer</summary>

If the lock is still there from a worker that crashed, this one returns normally. The offset is committed, and the message is never processed. Throw an error instead, so that it is retried. Better still: remove the lock, and let a unique key in the database recognize duplicates.

</details>

## One-liners
- **Durability**: "acks=all, two in-sync replicas, idempotent producer."
- **Commit**: "First the work, then the bookmark."
- **Return means done**: "A handler that swallows an error loses the message."
- **Lag**: "Growing lag means we are falling behind."

## Read more
- [Kafka: Design, message delivery semantics](https://kafka.apache.org/documentation/#semantics)
