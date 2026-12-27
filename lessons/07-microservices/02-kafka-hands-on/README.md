---
title: "Apache Kafka, hands-on"
summary: "Topics, partitions, keys, consumer groups and offsets, shown with a running broker."
minutes: 40
asked: often
needs: kafka
---

# 7.2 Apache Kafka, hands-on

Lesson 6.5 compared the brokers. Now we use one. **Kafka** is a log: messages are written at the end, kept in order, and stay there after they are read. Imagine a diary that many people may read, and each has a personal bookmark.

## The words

| Word | Meaning | In the diary |
| --- | --- | --- |
| **Broker** | one Kafka server. Several form a cluster | the library |
| **Topic** | a named log, such as `order.created` | one diary |
| **Partition** | a topic is split into parts | volumes of the diary |
| **Offset** | the number of a message inside its partition | page number |
| **Producer / consumer** | writes / reads | writer / reader |
| **Consumer group** | readers that share the work | a team with common bookmarks |

You may still read about **ZooKeeper**. Older versions needed it to manage the cluster. Since Kafka 4.0, it is gone, and Kafka manages itself with a protocol called **KRaft**.

## Start a broker

```bash
docker compose --profile brokers up -d     # Kafka on 9092, RabbitMQ on 5672
```

OrderFlow uses **Redpanda**: a different program that speaks the same protocol, starts faster, and is popular for development. Your code does not notice the difference.

## Which client library?

For years, **KafkaJS** was the standard in Node, and OrderFlow uses it. Its last release was in early 2023, and it is no longer maintained. For new projects, there are two good choices:

- **@confluentinc/kafka-javascript**: made by the company behind Kafka, built on a fast C library, with an API nearly identical to KafkaJS. We use it here.
- **@platformatic/kafka**: pure JavaScript with a modern, typed API.

A small helper for all lessons of this part:

```ts file=kafka.ts
import { KafkaJS } from "@confluentinc/kafka-javascript";

export const kafka = new KafkaJS.Kafka({
  kafkaJS: { brokers: [process.env.KAFKA_BROKERS ?? "localhost:9092"], logLevel: KafkaJS.logLevel.ERROR },
});

/** A new, empty topic for every run, so that old messages never disturb a lesson. */
export async function freshTopic(name: string, partitions: number): Promise<string> {
  const topic = `${name}-${Date.now()}`;
  const admin = kafka.admin();
  await admin.connect();
  await admin.createTopics({ topics: [{ topic, numPartitions: partitions }] }).catch(() => {}); // or auto-created
  await admin.disconnect();
  return topic;
}

/** Wait until something is true, and do not wait forever. */
export async function until(condition: () => boolean, ms = 30_000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error("timed out waiting");
    await new Promise((r) => setTimeout(r, 25));
  }
}
```

## Keys decide the order

Kafka promises order **only inside one partition**. The producer chooses the partition from the **key**: same key, same partition. So the key answers the question "which messages must stay in order?".

```ts file=keys.ts
import { freshTopic, kafka, until } from "./kafka.ts";

const topic = await freshTopic("orders", 3);
const producer = kafka.producer();
await producer.connect();

// Three orders, mixed. The key is the order id
const events = [["order-1", "created"], ["order-2", "created"], ["order-1", "paid"], ["order-3", "created"], ["order-2", "cancelled"], ["order-1", "shipped"]];
for (const [key, value] of events) await producer.send({ topic, messages: [{ key: key!, value: value! }] });

const consumer = kafka.consumer({ kafkaJS: { groupId: `demo-${topic}`, fromBeginning: true } });
await consumer.connect();
await consumer.subscribe({ topic });
const seen = new Map<string, { partitions: Set<number>; values: string[] }>();
let count = 0;
await consumer.run({
  eachMessage: async ({ partition, message }) => {
    const key = String(message.key);
    const entry = seen.get(key) ?? { partitions: new Set(), values: [] };
    entry.partitions.add(partition);
    entry.values.push(String(message.value));
    seen.set(key, entry);
    count++;
  },
});
await until(() => count === events.length);
for (const [key, { partitions, values }] of [...seen].sort()) {
  console.log(`${key}: ${partitions.size} partition, in order: ${values.join(" -> ")}`);
}
await consumer.disconnect();
await producer.disconnect();
```
```text output="node keys.ts"
order-1: 1 partition, in order: created -> paid -> shipped
order-2: 1 partition, in order: created -> cancelled
order-3: 1 partition, in order: created
```

OrderFlow does exactly this: `aggregateId`, the order id, is the key ([producer](https://github.com/myopaingthu/OrderFlow-Integration-Hub/blob/master/libs/kafka/src/kafka-producer.service.ts), [outbox publisher](https://github.com/myopaingthu/OrderFlow-Integration-Hub/blob/master/apps/outbox-publisher/src/outbox-publisher.service.ts)).

> [!WARNING]
> Order holds within one topic. OrderFlow uses one topic per event type, so there is no order *between* `order.created` and `order.cancelled`. If you need that, put all events of an order into one topic, `orders`, with the type inside the message.

## Consumer groups

Every group gets **all** messages. Inside a group, the partitions are divided among the members, so each message goes to **one** member.

```ts file=groups.ts
import { freshTopic, kafka, until } from "./kafka.ts";

const topic = await freshTopic("bookings", 2);
const received = { "email A": 0, "email B": 0, analytics: 0 };

async function start(name: keyof typeof received, group: string) {
  const consumer = kafka.consumer({ kafkaJS: { groupId: `${group}-${topic}`, fromBeginning: true } });
  await consumer.connect();
  await consumer.subscribe({ topic });
  await consumer.run({ eachMessage: async () => { received[name]++; } });
  return consumer;
}
const producer = kafka.producer();
await producer.connect();

const a = await start("email A", "email");
const b = await start("email B", "email"); // same group: shares the work with A
const c = await start("analytics", "analytics"); // another group: independent
await until(() => a.assignment().length === 1 && b.assignment().length === 1 && c.assignment().length === 2);

await producer.send({ topic, messages: Array.from({ length: 100 }, (_, i) => ({ key: `booking-${i}`, value: "confirmed" })) });
await until(() => received.analytics === 100 && received["email A"] + received["email B"] === 100);

console.log("analytics alone:", received.analytics);
console.log("email A + B:    ", received["email A"] + received["email B"], "| both did some of it:", received["email A"] > 0 && received["email B"] > 0);
await Promise.all([a, b, c].map((x) => x.disconnect()));
await producer.disconnect();
```
```text output="node groups.ts"
analytics alone: 100
email A + B:     100 | both did some of it: true
```

This gives you two rules for planning:

- **Partitions are the limit of parallel work.** With 6 partitions, a seventh member of a group has nothing to do.
- You can **add** partitions later, but then the same key may land in a different partition, and the order is broken at that moment. So start with a few more than you need, for example 6 or 12.

A new kind of group, the **share group**, removes the first limit: members share partitions and confirm each message separately, like a classic queue. It became production-ready with Kafka 4.2 in 2026. Node clients are only beginning to support it.

## Messages stay

Reading deletes nothing. Kafka removes messages after a time (`retention.ms`, 7 days by default) or above a size. A **compacted** topic keeps the newest message for every key forever, which is perfect for "the current state of each customer". That is why a new service can read the entire history and build its own data.

## Interview questions

### What is a partition, and why does it exist?
A topic is split into partitions so that several brokers can store it and several consumers can read it at the same time. Order is guaranteed only within a partition.

### How do you choose the key?
By what must stay in order, usually the id of the entity, such as the order. I also check that keys are spread evenly, because one very large customer as a key creates a hot partition.

### What happens if a group has more consumers than partitions?
The additional ones stay idle. They are useful only as a reserve.

### How do two services both receive every event?
They use different group ids. Each group has its own offsets and sees all messages.

### Kafka deletes messages after reading, true or false?
False. Messages stay until the retention time or size is reached. The group only moves its offset, so it can also go back and read again.

### What is KRaft?
Kafka's own way to manage cluster metadata, based on the Raft protocol. It replaced ZooKeeper, which was removed completely in version 4.0.

## Exercises

### Plan the topic
OrderFlow must handle 3,000 orders per second. One stock worker manages 400 per second. How many partitions at least? What do you choose?
<details>
<summary>Show the answer</summary>

3,000 / 400 = 7.5, so at least 8 consumers and 8 partitions. Leave room for growth and for catching up after a failure: 12 or 16. Then check that the database behind it can do 3,000 reservations per second too, because it is usually the real limit.

</details>

### Break the order
Change `keys.ts`: send without a key. What do you see, and why?
<details>
<summary>Show the answer</summary>

The events of one order are now spread over partitions, so "shipped" may be read before "created". Without a key, the producer distributes messages for even load.

</details>

## One-liners
- **Kafka**: "A log that is kept, not a queue that is emptied."
- **Key**: "Same key, same partition, same order."
- **Group**: "Groups are independent; members of a group share the partitions."
- **Partitions**: "They are the upper limit for parallel consumers."

## Read more
- [Kafka documentation: Introduction](https://kafka.apache.org/documentation/#introduction)
- [Confluent JavaScript client](https://github.com/confluentinc/confluent-kafka-javascript)
