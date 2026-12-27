---
title: "RabbitMQ, Kafka, SQS or Redis Streams"
summary: "Queue or log? The one difference that decides which broker you need."
minutes: 25
asked: often
needs: redis
level: advanced
---

# 6.5 RabbitMQ, Kafka, SQS or Redis Streams

BullMQ is made for jobs inside one application. When different applications, in different languages, exchange messages, you use a **message broker**. There are two families.

## Queue: a to-do list

Each message is **one task for one worker**. When it is done, it is deleted. Examples: RabbitMQ, SQS, BullMQ.

## Log: a diary

Messages are **written down in order and stay there**, for days or forever. Each reader has a bookmark (**offset**) and reads at its own speed. A new reader can start from the beginning. Examples: Kafka, Redis Streams, Kinesis.

| | RabbitMQ | Kafka | SQS | Redis Streams |
| --- | --- | --- | --- | --- |
| Model | queue with flexible routing | partitioned log | managed queue | small log |
| After reading | deleted | stays | deleted | stays until trimmed |
| Replay old messages | no (except its streams) | **yes** | no | yes |
| Order | per queue | per partition | only FIFO queues | per stream |
| Throughput | tens of thousands/s | millions/s | practically unlimited | hundreds of thousands/s |
| Operations | medium | demanding (or buy it) | none | you have Redis already |
| Choose it for | tasks, complex routing | event streams, analytics, many readers | AWS, simple and robust | moderate volume without a new system |

## Kafka in five words

- **Topic**: a named log, such as `bookings`.
- **Partition**: a topic is split into parts. **Order is guaranteed only within one partition.**
- **Key**: messages with the same key go to the same partition. Use the booking id, and all events of one booking stay in order.
- **Consumer group**: readers that share the work. Each partition is read by exactly one member. So with 6 partitions, at most 6 consumers work, and a seventh is idle.
- **Offset**: the bookmark of a group in each partition.

We can see the same ideas with Redis Streams, without installing Kafka. Lessons 7.2 and 7.3 use a real Kafka broker, and lesson 7.8 uses RabbitMQ.

```ts file=streams.ts
import { Redis } from "ioredis";
const redis = new Redis(process.env.REDIS_URL!);
await redis.del("bookings");
for (const id of [1, 2, 3, 4]) await redis.xadd("bookings", "*", "bookingId", String(id));

// Two groups: each gets ALL messages. Within a group, the members share them
await redis.xgroup("CREATE", "bookings", "email", "0");
await redis.xgroup("CREATE", "bookings", "analytics", "0");
type Reply = [string, [string, string[]][]][] | null;
async function read(group: string, consumer: string, count: number): Promise<string[]> {
  const reply = (await redis.xreadgroup("GROUP", group, consumer, "COUNT", count, "STREAMS", "bookings", ">")) as Reply;
  const messages = reply?.[0]?.[1] ?? [];
  for (const [id] of messages) await redis.xack("bookings", group, id); // "done". Without it, the message stays pending
  return messages.map(([, fields]) => fields[1]!);
}
console.log("email worker A:  ", await read("email", "A", 2));
console.log("email worker B:  ", await read("email", "B", 2));
console.log("analytics:       ", await read("analytics", "A", 10));

// Next year: a new group reads the entire history
await redis.xgroup("CREATE", "bookings", "loyalty", "0");
console.log("new loyalty team:", await read("loyalty", "A", 10));
await redis.quit();
```
```text output="node streams.ts"
email worker A:   [ '1', '2' ]
email worker B:   [ '3', '4' ]
analytics:        [ '1', '2', '3', '4' ]
new loyalty team: [ '1', '2', '3', '4' ]
```

## RabbitMQ in four words

Producers send to an **exchange**. **Bindings** decide which **queues** get a copy, by exact key (*direct*), by pattern such as `booking.*` (*topic*), or all (*fanout*). Consumers **ack** each message. `prefetch` limits how many unconfirmed messages a worker holds, which is backpressure.

## Delivery guarantees

- **At most once**: confirm first, then work. Messages can be lost. Fine for measurements.
- **At least once**: work first, then confirm. Duplicates are possible. **The normal choice.**
- **Exactly once**: Kafka offers it inside Kafka (read, process, write back). As soon as you send an email or write to another database, you need idempotency again.

## Schemas

A message is an API. Other teams depend on it, and old messages stay in the log. Use a schema, only add optional fields, never change the meaning, and include `id`, `type`, `time` and a version in each message.

## Interview questions

### Kafka versus RabbitMQ?
RabbitMQ is a queue broker: flexible routing, per-message acknowledgement, and messages disappear when they are processed. Kafka is a partitioned log: messages stay, many groups read independently, history can be replayed, and throughput is very high. For tasks I choose RabbitMQ or SQS. For event streams with many readers, Kafka.

### How does Kafka keep messages in order?
Only within a partition. I choose a key, such as the customer or booking id, so that related messages land in the same partition.

### What is a consumer group?
A set of consumers that share the partitions of a topic. Each partition has one reader within the group. Different groups are independent and each see all messages.

### What is consumer lag?
The distance between the newest message and the position of the group. It is the most important health number. If it grows, I need faster processing, or more partitions and consumers.

### Do you need Kafka?
Usually not at the beginning. A few hundred events per second fit into PostgreSQL with an outbox and BullMQ. Kafka pays off with many independent consumers, replay, or very high volume, and it has a real operating cost.

## Exercises

### Choose
(a) resize images, (b) GPS positions of 50,000 taxis for a live map, analytics and billing, (c) a small team on AWS connects two services.
<details>
<summary>Show the answer</summary>

(a) a job queue: BullMQ or SQS. (b) Kafka, key = taxi id: large volume, several readers, order per taxi. (c) SQS, with SNS or EventBridge if several receivers need the message.

</details>

## One-liners
- **Queue vs log**: "A queue is a to-do list, a log is a diary."
- **Order**: "Kafka orders within a partition, and the key chooses the partition."
- **Groups**: "Members of a group share the messages, groups do not."
- **Start small**: "PostgreSQL and a queue first, Kafka when I can name the reason."

## Read more
- [Kafka: Introduction](https://kafka.apache.org/intro)
- [RabbitMQ tutorials](https://www.rabbitmq.com/tutorials)
