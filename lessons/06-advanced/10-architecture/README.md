---
title: "Architecture: SOLID, layers and microservices"
summary: "Principles that keep code changeable, explained with Node examples, and when to split a system."
minutes: 35
asked: often
---

# 6.10 Architecture: SOLID, layers and microservices

Good architecture has one goal: **the next change should be easy.** Everything here is a tool for that, not a rule to obey.

## SOLID, in plain words

| | Principle | In plain words |
| --- | --- | --- |
| **S** | Single responsibility | one module, one reason to change |
| **O** | Open/closed | add behaviour by adding code, not by editing a long `if` |
| **L** | Liskov substitution | a replacement must keep the promises of the original |
| **I** | Interface segregation | ask only for what you need |
| **D** | Dependency inversion | business rules depend on an interface, not on Stripe |

The last one is the most valuable for backends. An example that shows O, I and D together:

```ts file=payments.ts
// The business code owns this small interface (D, I)
type PaymentProvider = { charge(cents: number, key: string): Promise<{ ok: boolean }> };

// Each provider adapts itself to it. A new one is a new entry, not a new "if" (O)
const providers: Record<string, PaymentProvider> = {
  card: { charge: async (cents) => ({ ok: cents < 100_000 }) },
  wallet: { charge: async () => ({ ok: true }) },
};

// Knows rules, not providers (S). Everything it needs comes in as an argument
const createCheckout = (deps: { provider: PaymentProvider; now: () => Date }) => ({
  async pay(booking: { id: string; cents: number; expiresAt: Date }) {
    if (booking.expiresAt <= deps.now()) return "expired";
    const { ok } = await deps.provider.charge(booking.cents, `booking-${booking.id}`);
    return ok ? "confirmed" : "declined";
  },
});

const now = () => new Date("2027-01-01T12:00:00Z");
const booking = { id: "7", cents: 5000, expiresAt: new Date("2027-01-01T12:05:00Z") };
console.log(await createCheckout({ provider: providers["card"]!, now }).pay(booking));
console.log(await createCheckout({ provider: providers["wallet"]!, now }).pay({ ...booking, expiresAt: new Date(0) }));
```
```text output="node payments.ts"
confirmed
expired
```

This selection among interchangeable parts is called the **strategy pattern**. Passing `provider` and `now` in is **dependency injection**. No framework is needed.

## Patterns you already know

| Pattern | Where you met it |
| --- | --- |
| Factory | `createLimiter()`, `createApp()` |
| Singleton | a module that exports one pool |
| Observer | EventEmitter, pub/sub |
| Decorator | `memoize(fn)`, middleware |
| Adapter | your `Mailer` around a provider's SDK |
| Repository | SQL in one place |
| Strategy | the payment providers above |

In an interview, name a pattern together with a *real use from your work*. A definition alone impresses nobody.

## Hexagonal architecture

Also called *ports and adapters*, and close to *clean architecture*. The core contains rules and knows nothing about the outside. It defines **ports** (interfaces). **Adapters** connect the ports to HTTP, PostgreSQL or Stripe.

```text
        HTTP adapter    queue adapter
               \          /
            [  core: rules  ]        arrows point inwards:
               /          \          the core imports nothing from outside
     PostgreSQL adapter   payment adapter
```

It is worth it when the rules are complicated and long-lived. For simple create-read-update-delete, it is four files where one would do.

## Monolith, modular monolith, microservices

| | Monolith | Modular monolith | Microservices |
| --- | --- | --- | --- |
| Deployments | one | one | many |
| Function call between parts | in memory | in memory, through a public interface | over the network: slow, can fail |
| Transactions | easy | easy | sagas |
| Teams | one or two | several | many, independent |
| Main risk | becomes a ball of mud | needs discipline | distributed complexity |

**Start with a modular monolith**: one application, clear modules, and modules use only each other's public functions, not each other's tables. If one part later needs its own release rhythm, its own scaling, or its own team, you can cut it out.

Microservices solve problems of *organization* more than of technology. Splitting too early often creates a **distributed monolith**: all the disadvantages of a network, and still everything must be deployed together. Part 7 is about this style in detail, beginning with lesson 7.1.

## In TicketRush
A modular monolith: `modules/auth`, `modules/events`, `modules/bookings`. The API and the worker are two processes from the same code, because they must scale differently.

## Interview questions

### Explain SOLID with an example.
Choose one or two letters and tell a story. For example dependency inversion: "Our checkout depended directly on Stripe's SDK. We defined a small interface and wrote an adapter. Tests became simple, and adding a second provider took one file."

### Monolith or microservices?
I start with a modular monolith, because changes and transactions are simple. I split off a service when there is a concrete reason: independent teams, very different load, or isolation. I name the costs: network failures, sagas, tracing, more operations.

### How do services communicate?
Synchronously by HTTP or gRPC when the caller needs an answer now, asynchronously by events when it does not. I prefer events, because a failed receiver then does not break the sender. And each service has its own database.

### What is dependency injection good for?
Parts become replaceable: tests use fakes, environments use different implementations, and the dependencies of a module are visible in its signature.

### Which principle do you follow most?
An honest answer: "Keep it simple. I accept some repetition until I have seen the third case, because a wrong abstraction is more expensive than duplicate code."

## Exercises

### Refactor
```ts
function shipping(country: string, cents: number) {
  if (country === "TH") return cents > 100000 ? 0 : 5000;
  if (country === "MM") return 9000;
  if (country === "SG") return cents > 200000 ? 0 : 12000;
  throw new Error("unknown country");
}
```
<details>
<summary>Show the answer</summary>

```ts
const rules: Record<string, { fee: number; freeFrom?: number }> = {
  TH: { fee: 5000, freeFrom: 100_000 }, MM: { fee: 9000 }, SG: { fee: 12_000, freeFrom: 200_000 },
};
function shipping(country: string, cents: number) {
  const rule = rules[country];
  if (!rule) throw new Error("unknown country");
  return rule.freeFrom !== undefined && cents > rule.freeFrom ? 0 : rule.fee;
}
```
A new country is now data, not code.

</details>

## One-liners
- **Goal**: "Architecture exists to make the next change cheap."
- **Dependency inversion**: "My rules own the interface, vendors adapt to it."
- **Start**: "Modular monolith first, services when there is a named reason."
- **Abstraction**: "Duplicate twice, abstract on the third time."

## Read more
- [Martin Fowler: MonolithFirst](https://martinfowler.com/bliki/MonolithFirst.html)
