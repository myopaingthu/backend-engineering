---
title: "Microservices: what they are and when to split"
summary: "The real reasons to split a system, the price you pay, and how to find good boundaries."
minutes: 30
asked: often
---

# 7.1 Microservices: what they are and when to split

A **monolith** is one application: one codebase, one deployment. **Microservices** are several small applications that work together over a network. Each has one job and can be released alone.

Think of a restaurant. A food truck is a monolith: one person cooks, serves and takes the money. It is fast and simple. A large hotel kitchen has separate stations, each with its own people and tools. It can serve a thousand guests, but now somebody has to coordinate, and orders travel on paper between stations. Paper gets lost.

## Our example: OrderFlow

This part follows a real project, [OrderFlow Integration Hub](https://github.com/myopaingthu/OrderFlow-Integration-Hub). It takes an order and moves it through stock, picking and delivery. Six NestJS services talk through Kafka:

```text
             POST /orders
                  |
             api-service ----- PostgreSQL (orders + outbox)
                                     |
                              outbox-publisher
                                     |
   ======================  Kafka  =================================
     | order.created     | stock.reserved      | picking.created      | *.dlq
  stock-worker        fulfillment-worker    delivery-worker         dlq-worker
  reserves stock      creates picking task  assigns a rider         keeps failed messages
```

TicketRush, the project of the other parts, is a *modular monolith*: one codebase, two processes. OrderFlow shows the other style. Compare them as you read.

## Good reasons to split

| Reason | Example |
| --- | --- |
| **Independent teams** | 8 teams waiting for one release train |
| **Different load** | video conversion needs 50 machines, the login needs 2 |
| **Different needs** | one part needs a GPU, or must be certified |
| **Isolation of failures** | a crash in reports must not stop orders |

"It is modern" and "Netflix does it" are not on the list. Microservices solve mostly *organizational* problems.

## The price

A function call takes nanoseconds and never gets lost. A network call takes milliseconds, and can fail, time out, or succeed without you knowing. Also, failures multiply. If a request needs several services one after another, all of them must work:

```ts file=availability.ts
const YEAR_HOURS = 365 * 24;
for (const services of [1, 5, 10, 30]) {
  const together = 0.999 ** services; // each one is up 99.9% of the time
  const down = (1 - together) * YEAR_HOURS;
  console.log(`${String(services).padStart(2)} services in a row: ${(together * 100).toFixed(2)}% up, about ${Math.round(down)} hours down per year`);
}
```
```text output="node availability.ts"
 1 services in a row: 99.90% up, about 9 hours down per year
 5 services in a row: 99.50% up, about 44 hours down per year
10 services in a row: 99.00% up, about 87 hours down per year
30 services in a row: 97.04% up, about 259 hours down per year
```

This is the strongest argument for **asynchronous** communication. In OrderFlow, a broken delivery worker does not stop new orders. Events wait in Kafka until it is back.

What else you now need: deployment for each service, tracing across services, retries, handling of duplicates, versioned messages, and someone who is on call for it all.

## Finding the boundaries

Split by **business capability**, not by technical layer. "Stock", "Delivery" and "Billing" are good services. "Database service" and "Validation service" are not, because every feature would touch all of them.

**Domain-driven design** calls such an area a **bounded context**. A useful test is the language: for the stock team, a "product" is a number on a shelf. For marketing, it is a text with pictures. The same word with different meanings is a sign of a boundary.

Check a boundary with two questions:
- Can we change and release this alone, most of the time?
- Does it own its data?

## Each service owns its data

The rule is **database per service**. Nobody else reads or writes its tables. Others ask through an API or listen to events. Why so strict? If two services share a table, neither can change it alone, and you are back to one big system.

| | Shared database | Database per service |
| --- | --- | --- |
| Joins and transactions | easy | not possible across services |
| Change a table | ask everyone | your decision |
| Independent releases | no | yes |
| Data in several places | no | yes, copies through events |

OrderFlow uses one shared PostgreSQL database for all services. That is a common and sensible first step, because it keeps the project small, and each worker still runs and scales alone. Say so openly in an interview, together with the next step: each service gets its own schema or database, and keeps its own copy of what it needs, fed by events.

The worst result has a name: the **distributed monolith**. Services that must be released together, call each other synchronously in long chains, and share tables. All the costs, none of the benefits.

## From monolith to services: the strangler fig

A strangler fig is a plant that grows around a tree until it replaces it. Do the same with an old system:

1. Put a **gateway** in front. Everything still goes to the monolith.
2. Choose one part with a clear boundary. Notifications are a typical first candidate.
3. Build it as a service, and send its traffic there. Keep the old path for a way back.
4. Move its data. Then delete the old code.
5. Repeat, or stop. Many systems are best with a monolith and three services.

Never rewrite everything at once.

## Interview questions

### What are microservices?
Small, independently deployable services, each built around one business capability and owning its data. They communicate over the network, synchronously or with events.

### When would you NOT use microservices?
With a small team, an unclear domain, or without automation for deployment and monitoring. I start with a modular monolith, because its boundaries can be corrected cheaply, and split when there is a concrete reason.

### Why should each service have its own database?
Otherwise, services are coupled through the schema: nobody can change a table alone, and one slow query hurts all. The price is that joins and transactions across services disappear, so I need events, copies of data, and sagas.

### How do you find service boundaries?
By business capability and language, looking for parts that change for the same reason and need the same data. If two services must always change together, they are one service.

### What is a distributed monolith?
Services that are separate processes but cannot be released, tested or run without each other. Typical causes are a shared database and long synchronous call chains.

### How do you break up a monolith?
Step by step with the strangler fig pattern: a gateway in front, one capability at a time, data last, and always with a way back.

## Exercises

### Judge a split
A shop is split into: `product-service`, `product-search-service`, `price-service`, `discount-service`, `cart-service`, `checkout-service`. Three developers. What do you say?
<details>
<summary>Show the answer</summary>

Too many for three people. Price and discount always change together, and a cart cannot work without prices. I would propose one application with modules for catalogue, pricing and checkout. Search may become separate, because it has its own technology (a search engine) and a different load.

</details>

### Give OrderFlow its own databases
Which service owns which table, if each gets its own database? What does the delivery worker then need to know, and from where?
<details>
<summary>Show the answer</summary>

api-service: `orders`. stock-worker: `products`. fulfillment-worker: `picking_tasks`. delivery-worker: `delivery_tasks`. Each has its own `outbox_events` and `processed_messages`. No worker may update `orders` any more. Instead, the order service listens to `stock.reserved`, `picking.created` and `delivery.created`, and updates the status itself. The delivery worker needs the address, so `picking.created` must contain it, or delivery keeps its own copy from `order.created`.

</details>

## One-liners
- **Why**: "Microservices let teams release independently; everything else is a cost."
- **Start**: "Modular monolith first, then split where it hurts."
- **Data**: "If two services share a table, they are one service."
- **Availability**: "Every synchronous hop multiplies the ways to fail."
- **Migration**: "Strangle the monolith, never rewrite it."

## Read more
- [Martin Fowler: Microservices guide](https://martinfowler.com/microservices/)
- [Strangler fig application](https://martinfowler.com/bliki/StranglerFigApplication.html)
