# Backend engineering

[![CI](https://github.com/myopaingthu/backend-engineering/actions/workflows/ci.yml/badge.svg)](https://github.com/myopaingthu/backend-engineering/actions/workflows/ci.yml)

From JavaScript basics to a production Node.js backend, in 78 lessons with runnable code. Everything leads to one project: **TicketRush**, a booking system that sells limited tickets to a crowd without ever selling one twice. Part 7 covers microservices with Kafka and RabbitMQ, using a second project, [OrderFlow](https://github.com/myopaingthu/OrderFlow-Integration-Hub).

- **Lessons** in simple English. Each has examples, common mistakes, interview questions with answers, exercises and one-liners.
- **Every printed output is real.** The outputs in the lessons are captured from the code, and CI runs all of it again on each push.
- **A website** made from the same files, with search, flashcards and progress: `npm run site`.

## Start

You need **Node 22.18 or newer**, and Docker for the lessons that use PostgreSQL or Redis.

```bash
git clone https://github.com/myopaingthu/backend-engineering.git
cd backend-engineering
npm install

npm run lesson            # list all lessons
npm run lesson 1.5        # show the files of lesson 1.5
node lessons/01-javascript/05-closures/counter.js

npm run site              # the website, on http://localhost:4000
```

Lessons with a database read `DATABASE_URL` and `REDIS_URL`:

```bash
docker compose up -d
export DATABASE_URL=postgres://app:app@localhost:5432/lessons REDIS_URL=redis://localhost:6379/2
node lessons/04-apis/05-transactions-and-locking/oversell.ts
```

Part 7 also needs Kafka and RabbitMQ: `docker compose --profile brokers up -d`.

Node runs the `.ts` files directly. There is no build step.

## TicketRush

```bash
docker compose up -d      # PostgreSQL and Redis
cp .env.example .env
npm run migrate
npm run seed              # 40 events. Users: customer@example.com, organizer@example.com / password123
npm start                 # terminal 1: the API, http://localhost:3000
npm run worker            # terminal 2: background jobs
npm run rush              # terminal 3: 500 buyers want 100 tickets, some click twice
```

A run with 2,000 buyers, on a small machine with two CPU cores:

```text
2000 buyers, 100 tickets, 2400 requests in 2.97s
201 held          100
201 replayed       20   <- double clicks, answered from the saved response
409 sold_out     2280
latency  p50 2227ms  p95 2748ms  p99 2790ms
database available=0 booked=100  NOT OVERSOLD
```

To start over, run `docker compose down -v`, which empties PostgreSQL **and** Redis. If you empty only the database, ids repeat, and the queue ignores the new jobs as duplicates.

Try it by hand:

```bash
TOKEN=$(curl -s localhost:3000/v1/auth/login -H 'content-type: application/json' \
  -d '{"email":"customer@example.com","password":"password123"}' | node -pe 'JSON.parse(fs.readFileSync(0)).accessToken')
curl -s localhost:3000/v1/events?limit=2
curl -s localhost:3000/v1/bookings -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -H 'idempotency-key: my-first-booking' -d '{"eventId":"1","quantity":2}'
curl -s localhost:3000/v1/bookings/1/pay -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{"card":"tok_visa"}'
```

Other cards: `tok_declined` is refused, `tok_outage` simulates a payment provider that is down.

```text
buyer -> rate limit -> login check -> API (Express, Zod)
                                       |-- cache (Redis)          reads
                                       |-- PostgreSQL             bookings, idempotency keys, outbox
                                       `-- payment provider       behind a circuit breaker
PostgreSQL outbox -> queue (BullMQ) -> worker -> emails, expiring holds, live counts (WebSocket)
```

| Where | What | Lesson |
| --- | --- | --- |
| [`app/src/app.ts`](app/src/app.ts) | the middleware chain on one screen | 4.2 |
| [`bookings/service.ts`](app/src/modules/bookings/service.ts) | stock, holds, idempotency, payment | 4.5, 6.1, 8.3 |
| [`auth/service.ts`](app/src/modules/auth/service.ts) | Argon2, refresh token rotation, reuse detection | 4.7 |
| [`lib/cache.ts`](app/src/lib/cache.ts) | cache-aside, single flight, jitter | 5.3 |
| [`middleware/rateLimit.ts`](app/src/middleware/rateLimit.ts) | limits in Redis with a fallback | 5.4 |
| [`lib/outbox.ts`](app/src/lib/outbox.ts), [`worker.ts`](app/src/worker.ts) | events, queues, schedules | 5.5 to 5.7, 6.4 |
| [`lib/payments.ts`](app/src/lib/payments.ts) | timeout and circuit breaker | 6.2 |
| [`realtime.ts`](app/src/realtime.ts) | WebSocket with heartbeat and Redis fan-out | 5.8 |
| [`server.ts`](app/src/server.ts) | graceful shutdown | 6.7 |
| [`app/test/`](app/test) | integration tests with a real database | 4.10 |

**This is a learning project.** The payment provider is simulated, and emails are only written to the log unless you set `SMTP_URL`.

## Commands

| Command | |
| --- | --- |
| `npm test` | integration tests (needs PostgreSQL and Redis) |
| `npm run typecheck` | check all TypeScript, lessons included |
| `npm run lessons:check` | run every example and compare it with its lesson |
| `npm run lessons:write` | save the code from the lessons as files and fill in real outputs |
| `npm run site` | build and serve the website |

To change an example, edit the code **in the lesson's README** and run `npm run lessons:write`. The README is the source, and the code files are made from it.

## Lessons

<!-- lessons -->

### 1. JavaScript

| | Lesson | What you learn |
| --- | --- | --- |
| 1.1 | [How JavaScript runs](lessons/01-javascript/01-how-javascript-runs/README.md) | The language, the engine and the runtime are three different things, and knowing which is which explains most surprises. |
| 1.2 | [Values, types and equality](lessons/01-javascript/02-values-and-types/README.md) | The eight types, why typeof null is "object", and how == and === really decide. |
| 1.3 | [Call stack, heap and references](lessons/01-javascript/03-stack-heap-and-references/README.md) | Where your data lives, why changing one variable can change another, and how to copy safely. |
| 1.4 | [Scope, hoisting and the TDZ](lessons/01-javascript/04-scope-and-hoisting/README.md) | Where a variable can be seen, why var is different, and what "temporal dead zone" means. |
| 1.5 | [Closures](lessons/01-javascript/05-closures/README.md) | A function remembers the variables around it, even after the outer function has finished. |
| 1.6 | [this, call, apply and bind](lessons/01-javascript/06-this-and-binding/README.md) | The value of this depends on how a function is called. Four rules cover every case. |
| 1.7 | [Prototypes and classes](lessons/01-javascript/07-prototypes-and-classes/README.md) | How objects share methods, what class really creates, and when to prefer composition. |
| 1.8 | [Arrays, objects, Map and Set](lessons/01-javascript/08-arrays-objects-maps/README.md) | The daily tools for data, which ones change the original, and how to choose the right container. |
| 1.9 | [Iterators and generators](lessons/01-javascript/09-iterators-and-generators/README.md) | How for...of works inside, and how to process a million rows without loading a million rows. |
| 1.10 | [The event loop](lessons/01-javascript/10-event-loop/README.md) | The order in which JavaScript runs callbacks, and why one bad loop can freeze a server. |
| 1.11 | [Promises and async/await](lessons/01-javascript/11-promises-and-async/README.md) | Doing things later, doing them together, and not losing errors on the way. |
| 1.12 | [Error handling](lessons/01-javascript/12-errors/README.md) | Expected failures versus bugs, where to catch, and how to keep the original cause. |
| 1.13 | [Modules, ESM and CommonJS](lessons/01-javascript/13-modules/README.md) | The two module systems, how they differ, and how to live with both. |
| 1.14 | [Garbage collection and memory leaks](lessons/01-javascript/14-memory-and-gc/README.md) | How memory is freed, the four usual leaks in servers, and how to see one happen. |
| 1.15 | [The JavaScript coding round](lessons/01-javascript/15-coding-round/README.md) | Debounce, throttle, deep clone, event emitter, LRU cache and friends, written the way interviewers want them. |

### 2. TypeScript

| | Lesson | What you learn |
| --- | --- | --- |
| 2.1 | [What TypeScript is and how it runs](lessons/02-typescript/01-why-typescript/README.md) | Types are notes for the checker. They disappear before your code runs, and that explains most confusion. |
| 2.2 | [Everyday types](lessons/02-typescript/02-everyday-types/README.md) | Objects, unions, optional fields, type versus interface, and why unknown beats any. |
| 2.3 | [Narrowing and discriminated unions](lessons/02-typescript/03-narrowing/README.md) | How the checker follows your if statements, and how to make it prove that no case is forgotten. |
| 2.4 | [Generics](lessons/02-typescript/04-generics/README.md) | Types with a blank to fill in, so one function can serve many types without losing information. |
| 2.5 | [Utility types, keyof and satisfies](lessons/02-typescript/05-utility-and-mapped-types/README.md) | Build new types from old ones, so that one change updates everything. |
| 2.6 | [Validating real data with Zod](lessons/02-typescript/06-runtime-validation/README.md) | Types cannot check what users send. A schema can, and it gives you the type for free. |
| 2.7 | [Conditional types, infer and brands](lessons/02-typescript/07-advanced-types/README.md) | Type-level if statements, pulling types apart, and making a UserId different from an OrderId. |
| 2.8 | [tsconfig and a professional setup](lessons/02-typescript/08-project-setup/README.md) | The options that matter, and the checks that run before every merge. |

### 3. Node.js core

| | Lesson | What you learn |
| --- | --- | --- |
| 3.1 | [Inside Node.js](lessons/03-nodejs/01-node-architecture/README.md) | V8, libuv, the thread pool, and why one thread can serve ten thousand connections. |
| 3.2 | [Event loop phases and nextTick](lessons/03-nodejs/02-event-loop-phases/README.md) | Timers, poll, check: the exact order inside Node, and the difference between setImmediate and nextTick. |
| 3.3 | [npm, versions and safe dependencies](lessons/03-nodejs/03-npm-and-packages/README.md) | package.json, what ^1.2.3 allows, why the lockfile matters, and how to choose a library. |
| 3.4 | [Buffers, streams and backpressure](lessons/03-nodejs/04-streams-and-buffers/README.md) | Handle a 10 GB file with 50 MB of memory by working on small pieces. |
| 3.5 | [EventEmitter and AsyncLocalStorage](lessons/03-nodejs/05-events-and-context/README.md) | Announce that something happened, and carry a request id through every function without passing it. |
| 3.6 | [Processes, signals and configuration](lessons/03-nodejs/06-process-and-config/README.md) | Environment variables, exit codes, Ctrl+C, and running other programs safely. |
| 3.7 | [HTTP from scratch](lessons/03-nodejs/07-http-from-scratch/README.md) | Build a small server without a framework, and see what frameworks do for you. |
| 3.8 | [CPU-heavy work: workers, cluster, queues](lessons/03-nodejs/08-cpu-heavy-work/README.md) | Three ways to get past one thread, and how to choose. |
| 3.9 | [Debugging and profiling](lessons/03-nodejs/09-debugging-and-profiling/README.md) | A method for finding slow code, memory problems and strange behaviour, instead of guessing. |

### 4. Building APIs

| | Lesson | What you learn |
| --- | --- | --- |
| 4.1 | [Express, Fastify, NestJS or Hono?](lessons/04-apis/01-choosing-a-framework/README.md) | The same API in four styles, what differs, and which one to pick for which project. |
| 4.2 | [Middleware and project structure](lessons/04-apis/02-middleware-and-structure/README.md) | How a request walks through your app, one error handler for everything, and where each kind of code belongs. |
| 4.3 | [REST API design and pagination](lessons/04-apis/03-rest-design/README.md) | URLs, methods and status codes that other developers can guess, and paging that stays fast on page 10,000. |
| 4.4 | [PostgreSQL from Node](lessons/04-apis/04-postgresql/README.md) | Connection pools, safe parameters, indexes you can prove, and the N+1 problem. |
| 4.5 | [Transactions, isolation and race conditions](lessons/04-apis/05-transactions-and-locking/README.md) | How two buyers can both get the last ticket, and four ways to stop it. |
| 4.6 | [ORMs, query builders and migrations](lessons/04-apis/06-orms-and-migrations/README.md) | Prisma, Drizzle, Kysely, TypeORM or plain SQL, and how to change a live database without downtime. |
| 4.7 | [Authentication: passwords, sessions and JWT](lessons/04-apis/07-authentication/README.md) | Store passwords safely, choose between sessions and tokens, and rotate refresh tokens. |
| 4.8 | [Authorization: roles, rules and ownership](lessons/04-apis/08-authorization/README.md) | The most common security hole on the web is a missing ownership check. Learn to close it. |
| 4.9 | [API security essentials](lessons/04-apis/09-api-security/README.md) | The OWASP Top 10 for Node developers: injection, XSS, CSRF, CORS, SSRF and safe defaults. |
| 4.10 | [Testing backends](lessons/04-apis/10-testing/README.md) | What to test at which level, real databases instead of mocks, and tests for race conditions. |

### 5. Essential backend libraries

| | Lesson | What you learn |
| --- | --- | --- |
| 5.1 | [The Node backend library map](lessons/05-libraries/01-library-map/README.md) | What a production backend needs, the popular choices for each job, and a sensible default. |
| 5.2 | [Redis essentials](lessons/05-libraries/02-redis/README.md) | The data structures, atomic operations, pub/sub, and what happens when memory is full. |
| 5.3 | [Caching without stale surprises](lessons/05-libraries/03-caching/README.md) | Cache-aside, expiry, invalidation, and the stampede that brings databases down. |
| 5.4 | [Rate limiting](lessons/05-libraries/04-rate-limiting/README.md) | Four algorithms, one Redis script, and the details that decide whether attackers get around it. |
| 5.5 | [Background jobs with BullMQ](lessons/05-libraries/05-queues-with-bullmq/README.md) | Answer the user now, do the slow work later, and survive crashes on the way. |
| 5.6 | [Queues in production](lessons/05-libraries/06-queues-in-production/README.md) | Priorities, rate limits, flows, dead letters, monitoring, and how BullMQ compares with the alternatives. |
| 5.7 | [Scheduled jobs](lessons/05-libraries/07-scheduled-jobs/README.md) | Cron expressions, and why your nightly report ran three times. |
| 5.8 | [Real time: polling, SSE and WebSocket](lessons/05-libraries/08-realtime/README.md) | Push data to users, keep dead connections out, and scale to more than one server. |
| 5.9 | [Logging with Pino](lessons/05-libraries/09-logging/README.md) | Logs that a machine can search, with a request id on every line and no secrets inside. |
| 5.10 | [Email and file uploads](lessons/05-libraries/10-email-and-uploads/README.md) | Two features every product needs, and the traps in both. |

### 6. Advanced backend engineering

| | Lesson | What you learn |
| --- | --- | --- |
| 6.1 | [Idempotency: safe to do twice](lessons/06-advanced/01-idempotency/README.md) | Networks fail in the worst moment. Make sure a repeated request does not charge the customer again. |
| 6.2 | [Timeouts, retries and circuit breakers](lessons/06-advanced/02-resilience/README.md) | How one slow partner brings down your entire system, and four patterns that stop it. |
| 6.3 | [Distributed locks](lessons/06-advanced/03-distributed-locks/README.md) | Only one server at a time, why locks with expiry can fail, and when you do not need one. |
| 6.4 | [Outbox, events and sagas](lessons/06-advanced/04-outbox-and-sagas/README.md) | Save data and send a message without losing either, and undo work across services. |
| 6.5 | [RabbitMQ, Kafka, SQS or Redis Streams](lessons/06-advanced/05-message-brokers/README.md) | Queue or log? The one difference that decides which broker you need. |
| 6.6 | [Observability: metrics and traces](lessons/06-advanced/06-observability/README.md) | Know that something is wrong before your users tell you, and find where in minutes. |
| 6.7 | [Health checks and graceful shutdown](lessons/06-advanced/07-graceful-shutdown/README.md) | Deploy at noon without a single failed request. |
| 6.8 | [Docker, CI and deployment](lessons/06-advanced/08-docker-and-cicd/README.md) | A small safe image, a pipeline that stops bad code, and ways to release without fear. |
| 6.9 | [Scaling: from one server to many](lessons/06-advanced/09-scaling/README.md) | Load balancers, replicas, sharding and the CAP theorem, in the order you will need them. |
| 6.10 | [Architecture: SOLID, layers and microservices](lessons/06-advanced/10-architecture/README.md) | Principles that keep code changeable, explained with Node examples, and when to split a system. |
| 6.11 | [GraphQL, gRPC and webhooks](lessons/06-advanced/11-api-styles/README.md) | When REST is not the best fit, and how to receive webhooks that you can trust. |

### 7. Microservices and events

| | Lesson | What you learn |
| --- | --- | --- |
| 7.1 | [Microservices: what they are and when to split](lessons/07-microservices/01-when-to-split/README.md) | The real reasons to split a system, the price you pay, and how to find good boundaries. |
| 7.2 | [Apache Kafka, hands-on](lessons/07-microservices/02-kafka-hands-on/README.md) | Topics, partitions, keys, consumer groups and offsets, shown with a running broker. |
| 7.3 | [Kafka in production: offsets, acks and lag](lessons/07-microservices/03-kafka-in-production/README.md) | When messages get lost or arrive twice, and the settings that decide it. |
| 7.4 | [Designing events and contracts](lessons/07-microservices/04-event-contracts/README.md) | What belongs in an event, how to change it without breaking others, and ids that tell the story. |
| 7.5 | [Outbox and inbox: a reliable pipeline](lessons/07-microservices/05-outbox-and-inbox/README.md) | Database, Kafka and a second service, with a crash in the worst place and still a correct result. |
| 7.6 | [Retries, dead letters and replay](lessons/07-microservices/06-retries-and-dead-letters/README.md) | What to do with a message that fails, without stopping everyone behind it. |
| 7.7 | [Sagas in practice: the life of an order](lessons/07-microservices/07-sagas-in-practice/README.md) | A process across services without a common transaction, and the two races that hide inside it. |
| 7.8 | [RabbitMQ, hands-on](lessons/07-microservices/08-rabbitmq/README.md) | Exchanges, bindings, acknowledgements and dead letters, and when it beats Kafka. |
| 7.9 | [Gateway, discovery and calls between services](lessons/07-microservices/09-service-communication/README.md) | How services find and call each other, what a gateway does, and how to test and trace it all. |
| 7.10 | [Present OrderFlow in an interview](lessons/07-microservices/10-present-orderflow/README.md) | The story, the decisions, the questions that will follow, and the upgrades that make it stronger. |

### 8. Interview room

| | Lesson | What you learn |
| --- | --- | --- |
| 8.1 | [The interview process and your story](lessons/08-interviews/01-telling-your-story/README.md) | What each round tests, how to talk about your projects, and what to say when you do not know. |
| 8.2 | [System design: the method, with a URL shortener](lessons/08-interviews/02-system-design-method/README.md) | A repeatable plan for 45 minutes, used on the most common question of all. |
| 8.3 | [System design: ticket booking](lessons/08-interviews/03-design-ticket-booking/README.md) | The design behind TicketRush, told the way you would tell it in an interview. |
| 8.4 | [System design: notifications and a rate limiter](lessons/08-interviews/04-design-notifications/README.md) | Two short designs that come up again and again, in the form of compact answers. |
| 8.5 | [Drills: what does it print, what is wrong?](lessons/08-interviews/05-drills/README.md) | Twenty-four quick tasks in the style of real interviews. Answer aloud before you look. |

<!-- /lessons -->
