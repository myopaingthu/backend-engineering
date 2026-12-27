---
title: "Designing events and contracts"
summary: "What belongs in an event, how to change it without breaking others, and ids that tell the story."
minutes: 25
asked: sometimes
---

# 7.4 Designing events and contracts

An event is an **API that you cannot take back**. Other teams depend on it, and old messages stay in the log for weeks. So design it with the same care as a public endpoint.

## The envelope

Put every event into the same outer form. Then logging, duplicate detection and tracing work the same everywhere. This is OrderFlow's [envelope](https://github.com/myopaingthu/OrderFlow-Integration-Hub/blob/master/libs/common/src/events/event-envelope.ts):

```json
{
  "eventId": "0f8e...",
  "eventType": "stock.reserved",
  "version": 1,
  "occurredAt": "2026-07-22T10:00:00.000Z",
  "source": "stock-worker",
  "correlationId": "7c1a...",
  "aggregateId": "order-42",
  "payload": { "orderId": "order-42", "items": [{ "sku": "A1", "qty": 2 }] }
}
```

| Field | What it is for |
| --- | --- |
| `eventId` | recognize duplicates |
| `eventType`, `version` | choose the right handler |
| `occurredAt` | when it *happened*, not when it was received |
| `correlationId` | the same for the entire story of one order |
| `aggregateId` | the Kafka key, which keeps the order |

A related id is the **causation id**: the `eventId` of the event that caused this one. The correlation id groups a story, and the causation id gives the sequence of cause and effect. If you like standards, look at **CloudEvents**, which defines names for such fields.

## Name facts, in the past

`order.created`, `payment.failed`, `stock.reserved`. Something happened, and nobody can refuse it. A name like `send.email` is a **command** to one receiver. Both can travel through a broker, but do not mix them up.

## How much data?

| Style | Payload | Good | Bad |
| --- | --- | --- | --- |
| **Thin** | only the id | small, never outdated | every receiver must call back: load and coupling |
| **Fat** (event-carried state) | everything a receiver needs | receivers are independent | larger, and more to keep compatible |

Usually, choose the middle: the ids, what changed, and the data that most receivers need. Leave out personal data where you can, because it stays in the log and is hard to delete.

## Change without breaking

**Allowed**: add an optional field. **Not allowed**: remove or rename a field, change its type, or change its meaning.

Receivers should be **tolerant readers**: use what they need, ignore what they do not know. And they convert old versions into the newest one *at the border*, so that the business code knows only one form:

```ts file=versions.ts
import { z } from "zod";

const Envelope = z.object({
  eventId: z.string(), eventType: z.literal("order.created"), version: z.number().int(),
  correlationId: z.string(), payload: z.unknown(),
});
const V1 = z.object({ orderId: z.string(), total: z.number() }); // euros or dollars? nobody knew
const V2 = z.object({ orderId: z.string(), totalCents: z.number().int(), currency: z.string().length(3) });
type OrderCreated = z.infer<typeof V2>;

/** The only place that knows about old versions */
function parseOrderCreated(raw: string): OrderCreated {
  const event = Envelope.parse(JSON.parse(raw));
  if (event.version === 1) {
    const old = V1.parse(event.payload);
    return { orderId: old.orderId, totalCents: Math.round(old.total * 100), currency: "USD" };
  }
  if (event.version === 2) return V2.parse(event.payload); // unknown extra fields are dropped
  throw new Error(`version ${event.version} is not supported yet`);
}

const event = (version: number, payload: object) =>
  JSON.stringify({ eventId: "e1", eventType: "order.created", version, correlationId: "c1", payload });
console.log(parseOrderCreated(event(1, { orderId: "42", total: 19.99 })));
console.log(parseOrderCreated(event(2, { orderId: "43", totalCents: 500, currency: "THB", newField: "ignored" })));
for (const bad of [event(3, {}), event(2, { orderId: "44" })]) {
  try { parseOrderCreated(bad); } catch (e) { console.log("rejected:", e instanceof z.ZodError ? `${e.issues[0]!.path.join(".")} is missing` : (e as Error).message); }
}
```
```text output="node versions.ts"
{ orderId: '42', totalCents: 1999, currency: 'USD' }
{ orderId: '43', totalCents: 500, currency: 'THB' }
rejected: version 3 is not supported yet
rejected: totalCents is missing
```

For a change that breaks things, publish **both versions** for a while, move the receivers, and then stop the old one. It is expand and contract again (lesson 4.6).

## Schema registry

With many teams, a promise is not enough. A **schema registry** stores the schema of every topic and refuses changes that would break readers, before they reach production. The usual formats are **Avro** and **Protobuf**: compact, binary and with fixed types. JSON with JSON Schema works as well.

Without a registry, put schemas into a shared package (OrderFlow has `libs/common`), and test in CI that old example messages can still be read.

## One id for the whole story

OrderFlow creates the `correlationId` when an order arrives, and every worker copies it into the events that it writes. In the logs of six services, one search shows the entire life of an order. Do the same across HTTP: take the header, keep it in `AsyncLocalStorage` (lesson 3.5), and send it on.

Easy to forget: *every* path must pass it on. A cancellation that creates a new id is missing from the story.

## Interview questions

### What belongs in an event?
A unique id, type, version, time, source, correlation id and entity id in the envelope. In the payload, the facts that receivers need. No secrets, and as little personal data as possible.

### Event or command?
A command asks one receiver to do something and can be refused. An event says that something happened, and any number of receivers may react. Commands are named in the imperative, events in the past tense.

### How do you change an event schema safely?
Only by adding optional fields. For breaking changes, I introduce a new version and publish both until all consumers have moved. A schema registry or contract tests enforce the rules.

### What is a tolerant reader?
A consumer that reads only the fields it needs and ignores unknown ones, so producers can add fields without breaking it.

### Correlation id versus event id?
The event id identifies one message, for duplicate detection. The correlation id is shared by all messages and logs of one business process, for tracing.

## Exercises

### Review this event
```json
{ "type": "updateUser", "user": { "name": "Ada", "passwordHash": "...", "email": "ada@x.dev" }, "time": "10:30" }
```
<details>
<summary>Show the answer</summary>

No event id, no version, no correlation id. The name is a command, and "update" does not say what changed: `user.email_changed` would. The password hash must never leave the service. "10:30" has no date and no time zone. And the user has no id.

</details>

## One-liners
- **Contract**: "An event is a public API that stays in the log."
- **Compatible**: "Add optional fields, never rename or remove."
- **Border**: "Old versions are converted at the border, the core knows one form."
- **Correlation**: "One id from the first click to the last worker."

## Read more
- [CloudEvents](https://cloudevents.io/)
- [Martin Fowler: What do you mean by event-driven?](https://martinfowler.com/articles/201701-event-driven.html)
