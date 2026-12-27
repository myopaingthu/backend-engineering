---
title: "GraphQL, gRPC and webhooks"
summary: "When REST is not the best fit, and how to receive webhooks that you can trust."
minutes: 30
asked: sometimes
---

# 6.11 GraphQL, gRPC and webhooks

REST is the default. Three other styles solve particular problems.

| | Best for | Price |
| --- | --- | --- |
| **REST** | public APIs, simple resources, caching | several requests for one screen |
| **GraphQL** | many different clients that need different data | caching, limits and performance are your work |
| **gRPC** | fast calls between your own services | not directly usable from browsers |
| **tRPC** | TypeScript on both sides, one team | only TypeScript |
| **Webhooks** | "tell me when something happens" | delivery, security, duplicates |

## GraphQL

The client writes exactly which fields it wants. One endpoint, one request.

```ts file=graphql.ts
import DataLoader from "dataloader";
import { buildSchema, graphql } from "graphql";

const venues = new Map([[1, { id: 1, city: "Bangkok" }], [2, { id: 2, city: "Yangon" }]]);
const events = [{ name: "Jazz", venueId: 1 }, { name: "Rock", venueId: 2 }, { name: "Opera", venueId: 1 }];
let queries = 0;

const schema = buildSchema(`
  type Venue { id: Int! city: String! }
  type Event { name: String! venue: Venue! }
  type Query { events: [Event!]! }`);

const run = async (label: string, loadVenue: (id: number) => unknown) => {
  queries = 0;
  const result = await graphql({
    schema,
    source: "{ events { name venue { city } } }", // the client chose these fields
    rootValue: { events: () => { queries++; return events.map((e) => ({ name: e.name, venue: () => loadVenue(e.venueId) })); } },
  });
  console.log(label, queries, "queries,", JSON.stringify((result.data as { events: unknown[] }).events[0]));
};
await run("naive:     ", (id) => { queries++; return venues.get(id); });

// DataLoader collects all ids of the same moment and asks once. One loader PER REQUEST
const loader = new DataLoader(async (ids: readonly number[]) => { queries++; return ids.map((id) => venues.get(id)); });
await run("DataLoader:", (id) => loader.load(id));
```
```text output="node graphql.ts"
naive:      4 queries, {"name":"Jazz","venue":{"city":"Bangkok"}}
DataLoader: 2 queries, {"name":"Jazz","venue":{"city":"Bangkok"}}
```

The N+1 problem (lesson 4.4) appears here naturally, and **DataLoader** is the standard answer. In production, also limit the depth and cost of queries, or somebody asks for "friends of friends of friends". Always authorize in the resolvers or services, for each object.

## gRPC

You describe functions and messages in a `.proto` file, and tools generate client and server code for many languages. Messages are binary (Protocol Buffers) and travel over HTTP/2. It is smaller and faster than JSON, has strict types, and supports streaming in both directions.

```text
service Tickets {
  rpc Reserve (ReserveRequest) returns (Booking);
  rpc WatchAvailability (EventId) returns (stream Availability);
}
```

Use it between internal services with many calls. For public APIs, stay with REST.

## Webhooks

A webhook reverses the direction: the payment provider calls *your* URL when something happens. Three things go wrong in practice, so handle all three:

```ts file=webhook.ts
import { createHmac, timingSafeEqual } from "node:crypto";
import express from "express";
import supertest from "supertest";

const SECRET = "whsec_demo";
const seen = new Set<string>(); // in production: a table with a unique key
const queue: string[] = [];

const app = express();
// The RAW bytes are needed: parsing and re-serializing would change them
app.post("/webhooks/payments", express.raw({ type: "application/json" }), (req, res) => {
  // 1. Is it really from them? And is it fresh? (protects against replay)
  const timestamp = req.get("x-timestamp") ?? "0";
  const expected = createHmac("sha256", SECRET).update(`${timestamp}.`).update(req.body as Buffer).digest();
  const given = Buffer.from(req.get("x-signature") ?? "", "hex");
  const fresh = Math.abs(Date.now() / 1000 - Number(timestamp)) < 300;
  if (given.length !== expected.length || !timingSafeEqual(given, expected) || !fresh) { res.status(401).end(); return; }

  // 2. Did we already get it? Providers deliver at least once
  const event = JSON.parse(String(req.body)) as { id: string; type: string };
  if (seen.has(event.id)) { res.status(200).send("duplicate"); return; }
  seen.add(event.id);

  // 3. Answer fast, work later. Slow answers look like failures and are sent again
  queue.push(event.type);
  res.status(200).send("accepted");
});

const send = async (label: string, body: string, secret = SECRET) => {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
  const res = await supertest(app).post("/webhooks/payments")
    .set({ "content-type": "application/json", "x-timestamp": timestamp, "x-signature": signature }).send(body);
  console.log(label, res.status, res.text);
};
const body = '{"id":"evt_1","type":"payment.succeeded"}';
await send("genuine:  ", body);
await send("again:    ", body);
await send("forged:   ", body, "wrong-secret");
console.log("work to do:", queue);
```
```text output="node webhook.ts"
genuine:   200 accepted
again:     200 duplicate
forged:    401
work to do: [ 'payment.succeeded' ]
```

Also: events can arrive **out of order**. Do not trust the order. When in doubt, ask the provider's API for the current state.

If *you* send webhooks: sign them, retry with backoff over hours, let customers see failed deliveries and send them again, and protect yourself from SSRF, because customers choose the URL.

## Interview questions

### REST versus GraphQL?
REST is simple, cacheable with normal HTTP tools, and good for public APIs. GraphQL lets each client select its data and avoids several round trips, which helps with many screens and clients. The price is work on N+1, query limits, caching and authorization per field.

### How do you solve N+1 in GraphQL?
With DataLoader: it collects the ids requested in one tick, loads them with a single query, and caches them for that request only.

### When would you use gRPC?
Between internal services with high traffic or streaming, and when several languages share one contract.

### How do you process webhooks safely?
Verify the HMAC signature over the raw body with a constant-time comparison, check the timestamp against replay, store the event id to ignore duplicates, put the work into a queue, and answer 2xx quickly.

### Webhook or polling?
Webhooks are immediate and cheap, but can be missed if my endpoint is down. Polling is simple and complete, but slower and wasteful. For important data, I use webhooks plus a regular comparison (reconciliation).

## Exercises

### The missed webhook
Your server was down for six hours and the provider gave up. How do you find the payments you missed?
<details>
<summary>Show the answer</summary>

A reconciliation job: once per hour, list all payments changed since the last check through the provider's API, compare them with your database, and process the missing ones with the *same* idempotent handler.

</details>

## One-liners
- **REST/GraphQL/gRPC**: "Public and simple, flexible clients, fast internal calls."
- **DataLoader**: "Batches per tick, caches per request."
- **Webhooks**: "Verify, deduplicate, answer fast, work later."
- **Safety net**: "Webhooks for speed, reconciliation for certainty."

## Read more
- [GraphQL: Best practices](https://graphql.org/learn/best-practices/)
