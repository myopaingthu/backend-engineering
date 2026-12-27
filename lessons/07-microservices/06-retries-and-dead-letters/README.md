---
title: "Retries, dead letters and replay"
summary: "What to do with a message that fails, without stopping everyone behind it."
minutes: 35
asked: often
needs: kafka
level: advanced
---

# 7.6 Retries, dead letters and replay

In a queue, a broken job can be put aside, and the next one runs. In a Kafka partition, messages are read **one after another**. If message 7 fails and you insist on it, messages 8, 9 and 10 wait. One bad message can stop a partition for hours. It is called a **poison message**.

## First question: will it ever work?

| | Temporary | Permanent |
| --- | --- | --- |
| Examples | database restarting, timeout, deadlock | invalid JSON, unknown order, bug in the code |
| Reaction | try again, with pauses | do not try again, put it aside at once |

OrderFlow has a class for this, [`NonRetryableError`](https://github.com/myopaingthu/OrderFlow-Integration-Hub/blob/master/libs/common/src/events/event-envelope.ts). A malformed message goes aside immediately. Waiting 35 seconds for it would only block the partition.

## The ladder and the dead-letter topic

1. Try immediately, then after 5 seconds, then after 30.
2. Still failing? Publish it to a **dead-letter topic**, such as `order.created.dlq`, together with the reason.
3. Commit the offset and go on with the next message.

```ts file=retry-dlq.ts
import { setTimeout as sleep } from "node:timers/promises";
import { freshTopic, kafka, until } from "../02-kafka-hands-on/kafka.ts";

class NonRetryableError extends Error {}
const PAUSES = [0, 20, 60]; // milliseconds here. In OrderFlow: 0, 5 and 30 seconds

const topic = await freshTopic("order.created", 1);
const dlqTopic = await freshTopic("order.created.dlq", 1);
const producer = kafka.producer();
await producer.connect();

let databaseUp = false;
const attempts: Record<string, number> = {};
async function reserveStock(order: { id: string; qty: number }) {
  attempts[order.id] = (attempts[order.id] ?? 0) + 1;
  if (order.qty <= 0) throw new NonRetryableError("quantity must be positive");
  if (order.id === "o2" && attempts["o2"]! < 3) throw new Error("deadlock, try again");
  if (order.id === "o4" && !databaseUp) throw new Error("database is down");
  console.log(`${order.id}: reserved after ${attempts[order.id]} attempt(s)`);
}

async function withRetry(value: string, work: () => Promise<void>) {
  for (const [i, pause] of PAUSES.entries()) {
    await sleep(pause); // with KafkaJS and long pauses: send heartbeats meanwhile
    try { return await work(); } catch (error) {
      const permanent = error instanceof NonRetryableError;
      if (!permanent && i < PAUSES.length - 1) continue;
      const reason = (error as Error).message;
      console.log(`${JSON.parse(value).id}: dead letter after ${i + 1} attempt(s): ${reason}`);
      // If THIS fails, let the error escape. Then the offset is not committed and nothing is lost
      await producer.send({ topic: dlqTopic, messages: [{ value: JSON.stringify({ originalTopic: topic, reason, originalEvent: value }) }] });
      return;
    }
  }
}

let handled = 0;
const consumer = kafka.consumer({ kafkaJS: { groupId: `stock-${topic}`, fromBeginning: true } });
await consumer.connect();
await consumer.subscribe({ topic });
await consumer.run({
  eachMessage: async ({ message }) => {
    const value = String(message.value);
    await withRetry(value, () => reserveStock(JSON.parse(value)));
    handled++;
  },
});
for (const order of [{ id: "o1", qty: 1 }, { id: "o2", qty: 1 }, { id: "o3", qty: 0 }, { id: "o4", qty: 1 }, { id: "o5", qty: 1 }]) {
  await producer.send({ topic, messages: [{ key: order.id, value: JSON.stringify(order) }] });
}
await until(() => handled === 5);

// Later: somebody fixed the database, looks at the dead letters, and replays the ones that can work now
databaseUp = true;
console.log("--- replay");
let looked = 0;
const operator = kafka.consumer({ kafkaJS: { groupId: `operator-${topic}`, fromBeginning: true } });
await operator.connect();
await operator.subscribe({ topic: dlqTopic });
await operator.run({
  eachMessage: async ({ message }) => {
    const letter = JSON.parse(String(message.value));
    if (letter.reason === "database is down") {
      await producer.send({ topic: letter.originalTopic, messages: [{ value: letter.originalEvent }] });
    } else console.log(`discarded: ${letter.originalEvent} (${letter.reason})`);
    looked++;
  },
});
await until(() => looked === 2 && handled === 6);
await Promise.all([consumer.disconnect(), operator.disconnect(), producer.disconnect()]);
```
```text output="node retry-dlq.ts"
o1: reserved after 1 attempt(s)
o2: reserved after 3 attempt(s)
o3: dead letter after 1 attempt(s): quantity must be positive
o4: dead letter after 3 attempt(s): database is down
o5: reserved after 1 attempt(s)
--- replay
discarded: {"id":"o3","qty":0} (quantity must be positive)
o4: reserved after 4 attempt(s)
```

Order o5 did not have to wait for o4 to be repaired. That is the entire point.

## Replay is only safe with an inbox

Perhaps the event *did* succeed, and only the confirmation failed. A replay would then count twice. OrderFlow is safe here: the event keeps its `eventId`, and the inbox of the consumer (lesson 7.5) recognizes it. That is why its [replay endpoint](https://github.com/myopaingthu/OrderFlow-Integration-Hub/blob/master/apps/api-service/src/dlq/dlq.service.ts) sends the *original* event and does not create a new one.

## Blocking or non-blocking retries

The ladder above waits **inside** the partition. Everyone behind it waits too, for up to 35 seconds.

| | Retry in place | Retry topics |
| --- | --- | --- |
| How | wait and try again in the handler | publish to `order.created.retry.5s`, then `.retry.30s`. Separate consumers wait |
| Order | kept | lost for this message |
| Others wait | yes | no |
| Choose when | order matters, short pauses | high volume, long pauses |

And there is a third case. If the **database is down**, *every* message will fail. Then dead letters are wrong: thousands of good messages would land there in minutes. Stop consuming (`consumer.pause()`), wait until the database is back, and continue. The messages are safe in Kafka.

## Making the dead letters useful

- **Store them where people can look.** OrderFlow's [dlq-worker](https://github.com/myopaingthu/OrderFlow-Integration-Hub/blob/master/apps/dlq-worker/src/dlq-worker.service.ts) writes them into a table with status `PENDING`, `REPLAYED` or `DISCARDED`, and a dashboard shows them.
- **Keep the context**: original topic, reason, number of attempts, time, the unchanged message.
- **Alert** when the number grows.
- **Never chain.** If the consumer of a DLQ fails, do not write into `*.dlq.dlq`. OrderFlow stops there with a critical log line.

## Interview questions

### What is a poison message?
A message that fails each time. In a partition, it blocks everything behind it. I limit the attempts, put it into a dead-letter topic, and continue.

### How do you design retries for a Kafka consumer?
First separate permanent from temporary errors. Permanent ones go to the DLQ immediately. Temporary ones are tried again with growing pauses, in place if order matters, or through retry topics if throughput matters.

### What do you do if publishing to the DLQ fails?
I must not commit. I let the error escape, so the message is delivered again. If I only log it, the message is lost.

### Is it safe to replay messages?
Only if consumers are idempotent. I send the original event with its original id, so consumers that already handled it skip it.

### The database is down for ten minutes. What should the consumer do?
Pause and wait, not fill the dead-letter topic. The messages are safe in Kafka, and the lag shows how far behind we are.

## Exercises

### Which topic, which order?
Order events: `created`, then `cancelled`. `created` fails and goes to a retry topic. What can happen, and what protects you?
<details>
<summary>Show the answer</summary>

`cancelled` is processed first, and later the retry reserves stock for a cancelled order. Protection: check the state in the same statement that changes it (lesson 7.7), so that a late `created` finds a cancelled order and does nothing.

</details>

## One-liners
- **Poison**: "One bad message must not stop the partition."
- **Two kinds**: "Temporary errors wait, permanent errors go aside at once."
- **DLQ write fails**: "Then do not commit."
- **Replay**: "Same event, same id, idempotent consumer."
- **Outage**: "If everything fails, pause; do not dead-letter."

## Read more
- [Confluent: Error handling patterns in Kafka](https://www.confluent.io/blog/error-handling-patterns-in-kafka/)
