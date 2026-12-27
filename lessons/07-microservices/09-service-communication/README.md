---
title: "Gateway, discovery and calls between services"
summary: "How services find and call each other, what a gateway does, and how to test and trace it all."
minutes: 30
asked: often
---

# 7.9 Gateway, discovery and calls between services

Events are the best choice when nobody waits. But a user who opens a page wants an answer *now*. Then services must call each other directly.

## The API gateway

Without a gateway, the browser would have to know the address of each service, and each would check logins itself. A **gateway** is the reception desk: one entrance for everything from outside.

It does: TLS, login check, rate limiting, routing, and sometimes combining several answers. It does **not** contain business rules. Otherwise it becomes the new monolith.

Products: Kong, Traefik, Envoy, NGINX, AWS API Gateway. If mobile and web need different data, give each its own small gateway, a **BFF** (backend for frontend).

## Combining answers, even when one fails

This gateway asks three services at the same time. One of them is too slow today. The page still works:

```ts file=gateway.ts
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";

const seenIds = new Set<string>();
async function service(data: object, delayMs = 0): Promise<{ url: string; server: Server }> {
  const server = createServer((req, res) => {
    seenIds.add(String(req.headers["x-correlation-id"]));
    setTimeout(() => res.end(JSON.stringify(data)), delayMs);
  });
  server.listen(0);
  await once(server, "listening");
  return { url: `http://localhost:${(server.address() as AddressInfo).port}`, server };
}
const orders = await service({ id: "42", status: "PICKING_CREATED" });
const stock = await service({ free: 17 });
const delivery = await service({ rider: "Rider A" }, 2_000); // in trouble today

async function call(url: string, correlationId: string, timeoutMs = 200): Promise<unknown> {
  const res = await fetch(url, { headers: { "x-correlation-id": correlationId }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.json();
}

/** GET /order-page/42 */
async function orderPage() {
  const correlationId = randomUUID(); // or the one that came with the request
  const optional = (p: Promise<unknown>) => p.catch((e: Error) => ({ unavailable: e.name }));
  const [order, stockInfo, deliveryInfo] = await Promise.all([
    call(orders.url, correlationId), // necessary: if this fails, the page fails
    optional(call(stock.url, correlationId)), // nice to have
    optional(call(delivery.url, correlationId)),
  ]);
  return { order, stock: stockInfo, delivery: deliveryInfo };
}
const start = Date.now();
console.log(await orderPage());
console.log("fast in spite of the slow service:", Date.now() - start < 600, "| one id in all services:", seenIds.size === 1);
for (const s of [orders, stock, delivery]) { s.server.closeAllConnections(); s.server.close(); }
```
```text output="node gateway.ts"
{
  order: { id: '42', status: 'PICKING_CREATED' },
  stock: { free: 17 },
  delivery: { unavailable: 'TimeoutError' }
}
fast in spite of the slow service: true | one id in all services: true
```

Everything from lesson 6.2 applies here: a timeout for each call, retries only for idempotent requests, and a circuit breaker.

## Avoid long chains

A calls B, B calls C, C calls D: the times add up, and each link can fail. Three ways out:

1. **Ask in parallel** from one place, as above.
2. **Keep a local copy.** The delivery service listens to `customer.address_changed` and stores the addresses it needs. Then it can work even if the customer service is down.
3. **CQRS** (command query responsibility segregation): writing and reading use different models. A separate read service listens to all events and prepares one ready-made table for each screen. OrderFlow's dashboard is a natural candidate.

The price of 2 and 3 is **eventual consistency**: the copy is a moment behind.

## How does a service find another?

Containers get new addresses with each deployment. **Service discovery** solves this. In Docker Compose and Kubernetes, you simply use a name: `http://stock-worker:3011`. The platform's DNS and load balancer do the rest. Outside of them, Consul is a known tool.

A **service mesh** (Istio, Linkerd) puts a small proxy next to each service, which takes care of encryption, retries and metrics without code. It is useful with dozens of services and too much for six.

## Trust between services

"It is inside our network" is not security. Services identify themselves too, with **mTLS** (certificates on both sides, often from the mesh) or short-lived tokens. The user's identity travels along in a signed token, and each service checks permissions for its own data.

## Tracing

With one process, a stack trace shows the way. With six, you need **distributed tracing** (lesson 6.6). OpenTelemetry sends the `traceparent` header with HTTP calls, and can put it into Kafka message headers as well. Then one trace shows the order from the first click to the rider. If you do not have that yet, a correlation id in all logs, as in OrderFlow, is an excellent first step.

## Testing

Starting all services for each test is slow and fragile. Test at four levels:

1. **Inside each service**: with real PostgreSQL and a real broker, and all others replaced.
2. **Contract tests** (Pact, or shared schemas): the consumer writes down which fields it needs, and the producer's CI checks that they are still there. This replaces most tests across services.
3. **A few end-to-end tests** for the most important path.
4. **In production**: canary releases, monitoring, and artificial orders that run every minute.

## Interview questions

### What does an API gateway do?
It is the single entrance: TLS, authentication, rate limiting, routing and sometimes aggregation. Business logic does not belong there. It must run in several copies, or it is a single point of failure.

### Synchronous or asynchronous communication?
Synchronous when the caller needs the answer to continue, such as a page. Asynchronous for everything else, because the receiver may be slow or down without hurting the sender. I avoid chains of synchronous calls.

### What is CQRS?
Separate models for writing and reading. The write side protects the rules, and the read side is a table prepared for a certain question, updated by events. It makes reads fast and simple, at the price of a short delay and more parts.

### How do services find each other in Kubernetes?
By the name of the Service object. Cluster DNS translates it into a stable address, and requests are spread over the healthy pods.

### How do you get data from several services for one screen?
API composition in the gateway or BFF with parallel calls, timeouts and fallbacks. If it is used heavily, a read model that is built from events.

### What is a contract test?
The consumer defines what it expects from an API or event. The provider runs these expectations in its own pipeline. Breaking changes are found before deployment, without starting all services together.

## Exercises

### Reduce the chain
`GET /cart` calls cart → product → price → discount, 80 ms each, one after another. What is the latency, and how do you improve it?
<details>
<summary>Show the answer</summary>

About 320 ms, and four services must be up. The cart service asks product, price and discount in parallel: about 80 + 80 = 160 ms. Better: it keeps a copy of names and prices, updated through events, and answers in 80 ms or less. At checkout, the price is verified again.

</details>

## One-liners
- **Gateway**: "One entrance for everything technical, and no business rules inside."
- **Sync vs async**: "Synchronous only if somebody is waiting for the answer."
- **Copies**: "A local copy fed by events beats a call in every request."
- **Contracts**: "Test the contract, not all services together."

## Read more
- [microservices.io: API composition](https://microservices.io/patterns/data/api-composition.html)
