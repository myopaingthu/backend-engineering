---
title: "The Node backend library map"
summary: "What a production backend needs, the popular choices for each job, and a sensible default."
minutes: 20
asked: often
---

# 5.1 The Node backend library map

A small API needs a framework and a database driver. A production API needs about ten more things. This lesson is your map. Come back to it whenever you start a project.

| Job | Sensible default | Also popular | Choose the other when |
| --- | --- | --- | --- |
| HTTP framework | Express or Fastify | NestJS, Hono | large team (Nest), edge (Hono) |
| Validation | Zod | Valibot, ArkType, Ajv | bundle size, JSON Schema |
| Database | PostgreSQL with `pg` | MySQL, MongoDB, SQLite | existing system, document-shaped data |
| ORM / builder | Drizzle or Prisma | Kysely, TypeORM | lesson 4.6 |
| Redis client | ioredis | `redis` (node-redis) | newest Redis features first |
| Cache helper | write your own small one | cache-manager, BentoCache, Keyv | several cache levels |
| In-memory cache | lru-cache | a `Map` with care | |
| Rate limiting | rate-limiter-flexible | express-rate-limit, @fastify/rate-limit, @nestjs/throttler | a simple limit on one framework |
| Background jobs | BullMQ | pg-boss, Agenda, Temporal | no Redis (pg-boss), long workflows (Temporal) |
| Scheduling | BullMQ job schedulers | croner, node-cron | a single process |
| Messages between services | RabbitMQ or SQS | Kafka, NATS | event streams, replay (Kafka) |
| Real time | ws or Socket.IO | SSE without a library | only server to client (SSE) |
| Logging | Pino | Winston | existing project |
| Metrics | @prometheus-io/client | OpenTelemetry metrics | you standardize on OpenTelemetry |
| Tracing | OpenTelemetry | vendor agents | |
| Password hashing | @node-rs/argon2, argon2 | bcrypt | existing hashes |
| JWT | jose | jsonwebtoken | older projects |
| Auth, complete | Better Auth, Auth.js | Passport, Keycloak, Auth0 | buy or build |
| Security headers | helmet | | |
| Circuit breaker | opossum | cockatiel | combined policies |
| Email | nodemailer | provider SDKs: Resend, SES, Postmark | |
| File upload | presigned URLs to S3 | busboy, multer | small files through your server |
| Tests | Vitest | node:test, Jest | no extra packages (node:test) |

> [!NOTE]
> Names change. In 2026, the well-known metrics package `prom-client` moved to `@prometheus-io/client`, and the old name now shows a deprecation warning at install. Read such warnings: they often name the successor.

## Do not install them all

Each row is a cost: updates, security notices, something to learn. Add a tool when you feel the problem:

```text
Day 1        framework, validation, database, logging, tests, security headers
First users  rate limiting, background jobs for email, error tracking
Growing      cache, metrics, tracing, circuit breakers
Large        message broker, several services
```

A cache added too early gives you bugs with old data, for a speed problem you do not have. Often one index makes the cache unnecessary.

## How to compare two libraries

Interviewers like the question "why did you choose X?". Use the same five points every time:

1. **Fit**: does it solve my problem, not a larger one?
2. **Health**: recent releases, several maintainers, answers to issues.
3. **Operations**: what does it need to run? BullMQ needs Redis. pg-boss needs only the PostgreSQL you already have.
4. **Failure**: what happens when it, or its server, is down?
5. **Exit**: how hard is it to replace? Hide it behind a small module of your own.

The fifth point in code. The app knows only `Mailer`, so the provider can change in one place, and tests use a fake:

```ts file=wrapper.ts
export type Mailer = { send(to: string, subject: string, text: string): Promise<void> };

const createConsoleMailer = (): Mailer => ({
  async send(to, subject) { console.log(`[dev mail] ${to}: ${subject}`); },
});
const createFakeMailer = () => {
  const sent: string[] = [];
  return { sent, async send(to: string) { sent.push(to); } } satisfies Mailer & { sent: string[] };
};

// Business code depends on the shape, not on a package
async function welcome(mailer: Mailer, email: string) { await mailer.send(email, "Welcome!", "Hello"); }

await welcome(createConsoleMailer(), "ada@x.dev");
const fake = createFakeMailer();
await welcome(fake, "bob@x.dev");
console.log("test can check:", fake.sent);
```
```text output="node wrapper.ts"
[dev mail] ada@x.dev: Welcome!
test can check: [ 'bob@x.dev' ]
```

## Interview questions

### Which libraries would you use for a new Node API, and why?
"Express or Fastify, Zod for input, PostgreSQL with Drizzle, Pino, Vitest with a real database, and helmet. When there is slow work, BullMQ with Redis. Then rate limiting on the same Redis. I add caching and tracing when measurements show the need." Always give the reason and the condition.

### BullMQ or pg-boss?
BullMQ is fast and rich in features, and needs Redis. pg-boss stores jobs in PostgreSQL: one system less to run, and a job can be created in the same transaction as the data, which removes the need for an outbox. Up to some hundreds of jobs per second, pg-boss is an excellent choice.

### ioredis or node-redis?
Both are mature. ioredis has long been the usual choice, with good cluster support, and BullMQ works with it. node-redis is the official client and gets new Redis features first. I follow what my other libraries use, to avoid having both.

### How do you decide whether to add a dependency?
Is it more than an afternoon of work to write correctly? Is it security-critical, such as cryptography? Then I use a library. Is it ten lines? Then I write it.

## Exercises

### Choose for a small project
A hotel's internal tool: 20 users, booking list, a nightly report by email. Which rows of the table do you need?
<details>
<summary>Show the answer</summary>

Framework, validation, PostgreSQL, logging, authentication with sessions, one scheduled job (pg-boss or croner), nodemailer. No Redis, no cache, no broker. Saying "I would leave that out" is a senior answer.

</details>

## One-liners
- **Default stack**: "Fastify or Express, Zod, PostgreSQL, Pino, Vitest; Redis and BullMQ when work moves to the background."
- **Timing**: "I add a tool when I can name the problem it solves."
- **Exit**: "I wrap third-party services in a small interface of my own."

## Read more
- [Node.js best practices](https://github.com/goldbergyoni/nodebestpractices)
