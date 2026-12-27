---
title: "Present OrderFlow in an interview"
summary: "The story, the decisions, the questions that will follow, and the upgrades that make it stronger."
minutes: 40
asked: often
---

# 7.10 Present OrderFlow in an interview

[OrderFlow Integration Hub](https://github.com/myopaingthu/OrderFlow-Integration-Hub) is the best answer to "have you worked with microservices or Kafka?", because it is running code with the difficult parts included. This lesson prepares you to present it.

## In 60 seconds

> "OrderFlow is an event-driven order platform with six NestJS services, PostgreSQL, Redis and Kafka, using Redpanda. An order goes through stock, picking and delivery, and each step is a separate worker. I kept the business logic small on purpose. The interesting part is reliability: an outbox so that events are never lost, idempotent consumers so that duplicates do no harm, retries with a dead-letter queue and replay, and metrics and a dashboard to see where each order is."

Then stop. Let them choose where to go deeper.

## The decisions

| Decision | Why | The alternative and its price |
| --- | --- | --- |
| Outbox | the database and Kafka share no transaction | sending directly: events get lost in a crash |
| `processed_messages` in the same transaction | Kafka delivers at least once | a Redis key: can disagree with the database |
| Order id as Kafka key | events of one topic stay in order for each order | no key: better distribution, no order |
| Choreography | only three steps | orchestrator: better overview, one more part |
| Retry in the consumer, with heartbeats | simple, keeps order | retry topics: do not block, but lose the order |
| Redpanda for development | starts quickly, same protocol | Apache Kafka: what production may use |

## The best story: the livelock

Use the STAR method (lesson 8.1):

- **Situation**: a worker looked busy, but one order did not move forward.
- **Task**: find out why a message was processed again and again.
- **Action**: the retry waited 30 seconds, as long as the session timeout. The broker believed that the consumer was dead, gave the partition away, and the offset was never committed. I made the waiting send heartbeats every 3 seconds, and wrote a regression test.
- **Result**: retries work as planned, and the test protects them.

It is short, technical, and shows a method. The other one is just as good: a Snappy-compressed message crashed the consumer inside the library while `/health` still said "ok". Now the health check knows whether the consumer is running.

Tell only what you really did and can explain in detail.

## What they will ask

Practise these aloud. They come from reading the code the way an interviewer would.

## Interview questions

### Are these real microservices if they share one database?
Honest answer: "Not in the strict sense. They are separately deployed and scaled services around one shared schema. For this size, it was the practical choice. The next step is a schema for each service, where the order service updates its own status from events, and no worker writes to `orders`."

### What happens if Kafka is down?
Orders are still accepted, because the event is only written to the outbox. The publisher tries again. I would also mention the limit: after five failed attempts a row is marked `FAILED`, so after a longer outage somebody must reset those rows. An improvement is to retry forever when the broker is unreachable, and to give up only on messages that are broken themselves.

### What happens if a worker dies in the middle?
The transaction is rolled back, and the offset is not committed. After the session timeout, another member gets the partition and processes the message again. If the transaction had already been committed, the inbox recognizes the duplicate.

### How do you scale the stock worker?
More partitions for `order.created` and more instances in the same group. First, the reservation must become a conditional update, because two workers could then reserve the same product at the same time (lesson 7.7).

### Why Redis, if PostgreSQL has everything?
For the product cache and rate limiting. The lock per order is an additional protection, not the guarantee: that is the inbox and the check of the order status in the transaction.

### What would you do differently today?
Choose two upgrades from the list below, and explain the failure that each one prevents. This answer impresses more than any feature.

## Exercises

These upgrades make the project stronger. Each prevents a real failure, and each is a good commit to talk about.

### 1. Reserve stock with one statement
In `stock-worker`, the free quantity is read first and increased later. With several partitions, two orders can both take the last item.
<details>
<summary>Show the answer</summary>

```ts
const updated = await tx.$executeRaw`
  UPDATE products SET reserved_qty = reserved_qty + ${item.qty}
  WHERE sku = ${item.sku} AND available_qty - reserved_qty >= ${item.qty}`;
if (updated === 0) throw new InsufficientStockError(item.sku); // rolls back earlier items of this order
```
Sort the items by SKU to avoid deadlocks. Because the error rolls everything back, write `STOCK_FAILED` and its event in a new transaction. Add a test with two parallel orders for the last item.

</details>

### 2. Cancel without losing stock
`cancelOrder` reads the status, decides whether to release stock, and then updates by id only. If the stock worker reserves in between, the order is cancelled but the stock stays reserved.
<details>
<summary>Show the answer</summary>

```ts
const changed = await tx.order.updateMany({
  where: { id, status: order.status }, // only if it is still what we decided with
  data: { status: 'CANCELLED' },
});
if (changed.count === 0) throw new ConflictException('Order changed, please try again');
```
Do this *before* releasing stock. The workers need the same condition when they change the status. Lesson 7.7 shows the race in running code.

</details>

### 3. Never lose a message in the consumer
Two places finish normally although the message was not processed: when the lock is held by someone else (`return`), and when writing to the DLQ fails (the error is only logged). In both cases the offset is committed.
<details>
<summary>Show the answer</summary>

Throw in both cases. For the lock: throw a retryable error, or remove the lock, because the inbox already protects the data. For the DLQ: rethrow after logging, so that Kafka delivers the message again. Test: a producer that rejects must make `handleWithRetry` reject as well.

</details>

### 4. Let the outbox survive a long outage
After five failures, roughly the first minute of a broker outage, rows become `FAILED` and stay there.
<details>
<summary>Show the answer</summary>

Distinguish the reasons. If the producer is not connected, or the error is a connection or timeout error, stop the round and do not count the attempt. Count attempts only for errors that belong to the message, such as "message too large". Alert on the age of the oldest pending row.

</details>

### 5. Two identical requests at the same time
`createOrder` looks for the idempotency key and then inserts. Two parallel requests both find nothing. The unique index stops the second one, but the client gets a 500.
<details>
<summary>Show the answer</summary>

Catch Prisma's error `P2002`, load the existing order, and return it as a replay with 200:
```ts
catch (e) {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
    const order = await this.prisma.order.findUniqueOrThrow({ where: { idempotencyKey } });
    return { order, replayed: true };
  }
  throw e;
}
```

</details>

### 6. Say it aloud
Record your 60 seconds, then answer all questions above without looking. Repeat tomorrow.
<details>
<summary>Show the answer</summary>

Check three things: did you say *why* for each decision, did you name one weakness yourself, and did you finish in time?

</details>

## One-liners
- **Pitch**: "Six services, one order, and no lost or doubled events."
- **Honest**: "Shared database today, one schema per service as the next step."
- **Strength**: "I can show the failure for every pattern I used."

## Read more
- [OrderFlow: Architecture](https://github.com/myopaingthu/OrderFlow-Integration-Hub/blob/master/docs/architecture.md)
- [OrderFlow: Retries and the dead-letter queue](https://github.com/myopaingthu/OrderFlow-Integration-Hub/blob/master/docs/retry-dlq.md)
