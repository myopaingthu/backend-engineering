---
title: "RabbitMQ, hands-on"
summary: "Exchanges, bindings, acknowledgements and dead letters, and when it beats Kafka."
minutes: 30
asked: sometimes
needs: rabbitmq
---

# 7.8 RabbitMQ, hands-on

Kafka is a diary. **RabbitMQ** is a post office. You hand in a letter with an address. The post office decides into which mailboxes it goes. When the receiver has confirmed it, the letter is gone.

| Word | Meaning | In the post office |
| --- | --- | --- |
| **Exchange** | receives messages and distributes them | the sorting centre |
| **Queue** | keeps messages until they are confirmed | a mailbox |
| **Binding** | rule from an exchange to a queue | "letters for Bangkok go here" |
| **Routing key** | the address on the message | `order.created` |
| **Ack** | "done, delete it" | signature on delivery |

You never send directly to a queue. You send to an exchange, and that is what makes the routing flexible.

## Routing

| Exchange type | Delivers to |
| --- | --- |
| **direct** | queues with exactly this key |
| **topic** | queues with a matching pattern: `*` is one word, `#` is any number of words |
| **fanout** | every bound queue |

```ts file=routing.ts
import amqp from "amqplib";

const connection = await amqp.connect(process.env.RABBITMQ_URL ?? "amqp://localhost:5672");
const channel = await connection.createConfirmChannel(); // the broker confirms what it has received
await channel.assertExchange("lesson.events", "topic", { durable: false, autoDelete: true });

const inbox: Record<string, string[]> = {};
async function subscribe(name: string, pattern: string) {
  const { queue } = await channel.assertQueue("", { exclusive: true }); // a temporary queue with a random name
  await channel.bindQueue(queue, "lesson.events", pattern);
  inbox[name] = [];
  await channel.consume(queue, (message) => {
    if (!message) return;
    inbox[name]!.push(message.fields.routingKey);
    channel.ack(message);
  });
}
await subscribe("stock ", "order.created"); // one exact kind
await subscribe("email ", "order.*"); // everything about orders
await subscribe("audit ", "#"); // everything

for (const key of ["order.created", "order.cancelled", "payment.failed"]) {
  channel.publish("lesson.events", key, Buffer.from(JSON.stringify({ id: 1 })));
}
await channel.waitForConfirms();
while (inbox["audit "]!.length < 3) await new Promise((r) => setTimeout(r, 20));
for (const [name, keys] of Object.entries(inbox)) console.log(name, keys);
await connection.close();
```
```text output="node routing.ts"
stock  [ 'order.created' ]
email  [ 'order.created', 'order.cancelled' ]
audit  [ 'order.created', 'order.cancelled', 'payment.failed' ]
```

With Kafka, a consumer reads the entire topic and ignores what it does not need. RabbitMQ does the filtering for it.

## Work queue with ack, prefetch and dead letters

- **Ack** after the work. If the worker dies before, RabbitMQ gives the message to another one.
- **Prefetch** limits how many unconfirmed messages a worker may hold. Without it, the first worker gets thousands, and the others have nothing to do.
- **Nack** without requeue sends the message to the **dead-letter exchange**.

```ts file=work-queue.ts
import { setTimeout as sleep } from "node:timers/promises";
import amqp from "amqplib";

const connection = await amqp.connect(process.env.RABBITMQ_URL ?? "amqp://localhost:5672");
const setup = await connection.createChannel();
const id = Date.now(); // new queues for each run
await setup.assertQueue(`tickets.dead.${id}`, { durable: true });
await setup.assertQueue(`tickets.${id}`, {
  durable: true, // the queue survives a restart
  arguments: {
    "x-queue-type": "quorum", // copied to several brokers: the right type for important data
    "x-dead-letter-exchange": "", // the default exchange delivers by queue name
    "x-dead-letter-routing-key": `tickets.dead.${id}`,
  },
});

const done = { fast: 0, slow: 0 };
async function startWorker(name: keyof typeof done, ms: number) {
  const channel = await connection.createChannel();
  await channel.prefetch(1); // give me the next one when I have finished
  await channel.consume(`tickets.${id}`, async (message) => {
    if (!message) return;
    const { n } = JSON.parse(String(message.content));
    if (n === 13) { channel.nack(message, false, false); return; } // hopeless: to the dead letters
    await sleep(ms);
    done[name]++;
    channel.ack(message);
  });
}
await startWorker("fast", 5);
await startWorker("slow", 60);
for (let n = 1; n <= 40; n++) setup.sendToQueue(`tickets.${id}`, Buffer.from(JSON.stringify({ n })), { persistent: true });
while (done.fast + done.slow < 39) await sleep(20);
await sleep(100);

console.log("all done:", done.fast + done.slow, "| the fast worker did more:", done.fast > done.slow);
console.log("dead letters:", (await setup.checkQueue(`tickets.dead.${id}`)).messageCount);
await setup.deleteQueue(`tickets.${id}`);
await setup.deleteQueue(`tickets.dead.${id}`);
await connection.close();
```
```text output="node work-queue.ts"
all done: 39 | the fast worker did more: true
dead letters: 1
```

## Reliable settings

Three things must be durable: the **queue** (`durable: true`), the **message** (`persistent: true`), and the confirmation (a **confirm channel**, and wait for it). For important data, use **quorum queues**, which are copied to several nodes. The older mirrored queues were removed in version 4.

Delivery is at least once, as everywhere. The inbox from lesson 7.5 works here in the same way.

## RabbitMQ or Kafka?

| Question | RabbitMQ | Kafka |
| --- | --- | --- |
| One task for one worker, any order | **yes** | possible |
| Complicated routing | **yes** | no |
| Delays and priorities per message | **yes** | no |
| Many services read the same events | possible | **yes** |
| Read old events again | no (only with its streams) | **yes** |
| Strict order for each entity | hard with several workers | **yes** |
| Very high volume | tens of thousands per second | **millions** |

A short version for the interview: *RabbitMQ distributes work, Kafka records history.*

Would OrderFlow work with RabbitMQ? Yes. A topic exchange, one queue per worker, the same outbox and the same inbox. It would lose the replay of old events and the order per key with several workers. Patterns are more important than products.

In NestJS, `@nestjs/microservices` offers one interface for Kafka, RabbitMQ, NATS, Redis and gRPC. It is quick to begin with. OrderFlow uses the client directly, because it needs full control over retries and offsets.

## Interview questions

### What is an exchange?
The entry point for messages in RabbitMQ. Producers send to an exchange, and its type and bindings decide which queues get a copy.

### What does prefetch do?
It limits the number of unacknowledged messages per consumer. A low value distributes work fairly and gives backpressure. A higher value improves throughput for fast handlers.

### When does RabbitMQ deliver a message again?
When the connection closes before the ack, or the consumer rejects it with requeue. The message is then marked as redelivered. So consumers must be idempotent.

### When do you choose RabbitMQ over Kafka?
For task distribution, flexible routing, priorities and delays, at moderate volume and without the need to replay. I choose Kafka for event streams with many readers, order per key, history and very high volume.

### How do you keep messages safe when the broker restarts?
Durable queues, persistent messages, publisher confirms, and quorum queues over at least three nodes.

## Exercises

### Endless loop
A worker does `channel.nack(message, false, true)` for every error. What happens with a broken message?
<details>
<summary>Show the answer</summary>

`true` means requeue. The message returns to the queue immediately, fails again, and so on, thousands of times per second. Use requeue only for short problems, count attempts (quorum queues have a delivery limit), and then send it to the dead letters.

</details>

## One-liners
- **RabbitMQ**: "Exchanges route, queues store, consumers confirm."
- **Prefetch**: "One at a time makes the distribution fair."
- **Safe**: "Durable queue, persistent message, publisher confirm."
- **Choice**: "RabbitMQ distributes work, Kafka records history."

## Read more
- [RabbitMQ tutorials](https://www.rabbitmq.com/tutorials)
