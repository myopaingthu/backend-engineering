---
title: "Logging with Pino"
summary: "Logs that a machine can search, with a request id on every line and no secrets inside."
minutes: 20
asked: sometimes
---

# 5.9 Logging with Pino

At 3 a.m., something is wrong in production. You cannot attach a debugger. Logs are all you have. Good logs answer: **what happened, to whom, when, and in which request?**

## Structured logs

`console.log("user " + id + " failed")` is a sentence for humans. With ten million lines, you need data for machines: JSON.

```ts file=structured.ts
import { pino } from "pino";

const logger = pino({
  base: undefined, timestamp: false, // shortened for this lesson. Keep both in production
  formatters: { level: (label) => ({ level: label }) },
  redact: ["password", "*.token", "req.headers.authorization"],
});
logger.info({ bookingId: "42", ms: 35 }, "booking created");
logger.debug("not printed: the level is info");
logger.warn({ user: { id: "7", token: "abc" }, password: "hunter2" }, "strange login");
logger.error({ err: Object.assign(new Error("card declined"), { stack: "Error: card declined\n    at pay (...)" }) }, "payment failed");
```
```text output="node structured.ts"
{"level":"info","bookingId":"42","ms":35,"msg":"booking created"}
{"level":"warn","user":{"id":"7","token":"[Redacted]"},"password":"[Redacted]","msg":"strange login"}
{"level":"error","err":{"type":"Error","message":"card declined","stack":"Error: card declined\n    at pay (...)"},"msg":"payment failed"}
```

Now you can search for `bookingId = 42` or draw a chart of `ms`. The rule for Pino: **data first, message second**, and the message always the same text. Do not build ids into the message.

## Levels

| Level | Meaning | Example |
| --- | --- | --- |
| `error` | something broke, a person should look | database unreachable |
| `warn` | strange, but we continued | retry succeeded, cache down |
| `info` | normal important events | booking confirmed, server started |
| `debug` | details for development | SQL text, payloads |

A declined card is `info`, not `error`: the system worked as planned. If everything is an error, nobody reads errors.

## One id per request

With many requests at once, the lines mix. Give each request an id, and add it to every line with `AsyncLocalStorage` (lesson 3.5):

```ts file=request-id.ts
import { AsyncLocalStorage } from "node:async_hooks";
import { pino } from "pino";

const context = new AsyncLocalStorage<{ requestId: string }>();
const logger = pino({
  base: undefined, timestamp: false,
  formatters: { level: (label) => ({ level: label }) },
  mixin: () => context.getStore() ?? {}, // called for every line
});
async function reserveSeat() {
  await new Promise((r) => setTimeout(r, 5));
  logger.info("seat reserved"); // knows nothing about requests
}
await Promise.all(["r-1", "r-2"].map((requestId) => context.run({ requestId }, reserveSeat)));
```
```text output="node request-id.ts"
{"level":"info","requestId":"r-1","msg":"seat reserved"}
{"level":"info","requestId":"r-2","msg":"seat reserved"}
```

Accept an incoming `x-request-id` (check its format), send it on to other services and into jobs, and return it to the client. When a customer sends you the id, you find the complete story.

## Where do logs go?

Write to **stdout** and nothing else. The platform collects them: Docker, Kubernetes, then Loki, Elasticsearch, Datadog or CloudWatch. Your app should not manage log files.

Use `pino-pretty` for readable output in development only: `node app.ts | npx pino-pretty`.

## Never log

Passwords, tokens, card numbers, complete request bodies, and more personal data than you need. Logs are copied to many places and kept for a long time. Use `redact`, and still think before you log an entire object.

## Pino or Winston?

**Pino** is fast, JSON by default, and built into Fastify. **Winston** is older and very flexible, with many "transports". For new services, Pino. Speed matters, because logging happens on your one thread.

## In TicketRush
[`logger.ts`](../../../app/src/lib/logger.ts) is 10 lines: level, request id, redaction. The [middleware](../../../app/src/middleware/requestContext.ts) writes one line per request with route, status and duration.

## Interview questions

### Why structured logging?
Machines can filter, count and connect JSON fields. I can search by booking id, or alert on a field, without fragile text patterns.

### What is a correlation id?
An id that belongs to one request and travels through all services, jobs and log lines. It connects the pieces into one story.

### Logs, metrics or traces?
Metrics tell me *that* something is wrong and since when. Traces show *where* in the chain. Logs explain *why* in detail. I start with metrics for alerts.

### How do you keep logging from hurting performance?
A fast logger, sensible levels, no huge objects, and formatting in another thread or process. For very busy endpoints, sample successful requests and keep all errors.

## Exercises

### Improve this line
```ts
console.log("Error for user " + user.email + ": " + JSON.stringify(req.body));
```
<details>
<summary>Show the answer</summary>

```ts
logger.error({ err, userId: user.id, route: "POST /login" }, "login failed");
```
Structured, with the error object and its stack, an id and not an email, and no body, which contains the password.

</details>

## One-liners
- **Structured**: "Data first, constant message second."
- **Correlation id**: "One id from the first request to the last job."
- **stdout**: "The app writes to stdout, the platform does the rest."
- **Secrets**: "Redact by default."

## Read more
- [Pino](https://getpino.io/)
