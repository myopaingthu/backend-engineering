---
title: Express, Fastify, NestJS or Hono?
summary: The same API in four styles, what differs, and which one to pick for which project.
minutes: 25
asked: often
---
All four do the same basic job: match a URL to a function. They differ in how much they decide for you.

| | Express 5 | Fastify 5 | NestJS 12 | Hono |
| --- | --- | --- | --- | --- |
| Style | minimal, middleware | minimal, plugins and schemas | full structure: modules, classes, dependency injection | minimal, web standards |
| Decides for you | almost nothing | validation, logging, serialization | nearly everything | little |
| Best for | learning, small and medium apps, the largest ecosystem | high throughput, schema-first APIs | large teams, long-lived business systems | edge and serverless, also runs on Deno and Bun |
| Feels like | a toolbox | a faster toolbox | Laravel, Spring, Angular | a modern, tiny Express |

## Express: you assemble it

```ts file=express-app.ts
import express from "express";
import { once } from "node:events";
import type { AddressInfo } from "node:net";

const app = express();
app.use(express.json());
app.get("/events/:id", (req, res) => {
  res.json({ id: Number(req.params.id), name: "Jazz" });
});

const server = app.listen(0);
await once(server, "listening");
const res = await fetch(`http://localhost:${(server.address() as AddressInfo).port}/events/7`);
console.log(res.status, await res.json());
server.close();
```
```text output="node express-app.ts"
200 { id: 7, name: 'Jazz' }
```

## Fastify: describe the data, get speed and safety

You give each route a JSON Schema. Fastify validates the input and builds a fast serializer for the output. Fields that are not in the response schema are dropped, which prevents leaking a password hash by accident.

```ts file=fastify-app.ts
import Fastify from "fastify";

const app = Fastify();
app.get<{ Params: { id: number } }>("/events/:id", {
  schema: {
    params: { type: "object", properties: { id: { type: "integer", minimum: 1 } } },
    response: { 200: { type: "object", properties: { id: { type: "integer" }, name: { type: "string" } } } },
  },
}, async (req) => ({ id: req.params.id, name: "Jazz", internalNote: "never sent" }));

// inject() tests a route without opening a port
console.log((await app.inject("/events/7")).json());
console.log((await app.inject("/events/abc")).json().message);
```
```text output="node fastify-app.ts"
{ id: 7, name: 'Jazz' }
params/id must be integer
```

## NestJS: structure for teams

Nest gives every kind of code a place. **Controllers** handle HTTP, **providers** (services) contain logic, **modules** group them. **Dependency injection** creates the objects and passes them in, so a test can pass a fake one.

```ts file=nest-app.ts
import "reflect-metadata";
import { Controller, Get, Inject, Injectable, Module, NotFoundException, Param, ParseIntPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class EventsService {
  find(id: number) {
    if (id !== 7) throw new NotFoundException("no such event");
    return { id, name: "Jazz" };
  }
}

@Controller("events")
class EventsController {
  private readonly events: EventsService;
  constructor(@Inject(EventsService) events: EventsService) { this.events = events; }

  @Get(":id")
  one(@Param("id", ParseIntPipe) id: number) { return this.events.find(id); }
}

@Module({ controllers: [EventsController], providers: [EventsService] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = await app.getUrl();
for (const id of ["7", "8", "x"]) {
  const res = await fetch(`${url}/events/${id}`);
  console.log(id, res.status, ((await res.json()) as { message?: string; name?: string }).message ?? "ok");
}
await app.close();
```
```text output="tsx nest-app.ts"
node:internal/modules/run_main:123
    triggerUncaughtException(
    ^

Error: Transform failed with 2 errors:
./nest-app.ts:16:14: ERROR: Parameter decorators only work when experimental decorators are enabled
./nest-app.ts:19:6: ERROR: Parameter decorators only work when experimental decorators are enabled
    at failureErrorWithLog (/home/claude/backend-engineering/node_modules/esbuild/lib/main.js:1752:15)
    at /home/claude/backend-engineering/node_modules/esbuild/lib/main.js:1019:50
    at responseCallbacks.<computed> (/home/claude/backend-engineering/node_modules/esbuild/lib/main.js:886:9)
    at handleIncomingPacket (/home/claude/backend-engineering/node_modules/esbuild/lib/main.js:941:12)
    at Socket.readFromStdout (/home/claude/backend-engineering/node_modules/esbuild/lib/main.js:864:7)
    at Socket.emit (node:events:519:28)
    at addChunk (node:internal/streams/readable:561:12)
    at readableAddChunkPushByteMode (node:internal/streams/readable:512:3)
    at Readable.push (node:internal/streams/readable:392:5)
    at Pipe.onStreamRead (node:internal/stream_base_commons:189:23) {
  name: 'TransformError'
}

Node.js v22.24.0
```

A request in Nest passes these stations: middleware → **guard** (may you?) → **interceptor** (before) → **pipe** (validate and convert) → controller → interceptor (after). An **exception filter** catches errors. Nest runs on Express by default and can run on Fastify.

If you know Laravel, Nest feels familiar: service container, middleware, guards for authentication, form requests become pipes and DTOs, jobs and queues have official modules.

## How to choose

1. **What does the team know?** This is usually the strongest argument.
2. **How big will it be?** With one or two developers, use Express, Fastify or Hono. With several teams over years, Nest's rules pay off.
3. **Where does it run?** On edge platforms, use Hono.
4. **Does speed decide?** Rarely. In a real API, the database takes most of the time. The difference between frameworks is a fraction of a millisecond per request.

TicketRush uses **Express**, because you see every piece being connected. When you understand that, the others are easy to learn.

## Interview questions

### Express versus NestJS?
Express is a small library: routing and middleware, and I decide everything else. Nest is a framework on top of Express or Fastify, with modules, dependency injection, and standard places for validation, authorization and errors. I choose Express for small services, and Nest when many developers need one shared structure.

### Why is Fastify faster than Express?
It compiles schemas into validation and serialization functions, uses an efficient router, and has less work per request. In practice, the database usually matters more.

### What is dependency injection?
A class receives what it needs from outside and does not create it. That makes parts replaceable: a fake mailer in tests, another payment provider in production. A framework container can do the wiring, but passing arguments to a function is dependency injection too.

### Explain the NestJS request lifecycle.
Middleware, guards, interceptors, pipes, the handler, interceptors again for the response, and exception filters for errors. Guards decide access, pipes validate and convert, interceptors wrap the call, for example for logging or caching.

### What changed in Express 5?
Rejected promises in async handlers go to the error handler automatically. In Express 4, I had to catch them myself, or the request would hang. Route pattern syntax changed too, and old Node versions are no longer supported.

## Exercises

### Defend a choice
A startup with two developers builds an API and expects to grow to ten developers in two years. Express or Nest?
<details>
<summary>Show the answer</summary>

Both can be right. The interviewer wants your reasons. For example: "Express or Fastify with clear folders per feature and schemas now, because two people move faster. I would switch new modules to Nest only if the structure becomes a problem." Or: "Nest from the start, because both developers know it already." Name the cost of your choice.

</details>

## One-liners
- **Express**: "A toolbox; the structure is my job."
- **Fastify**: "Schemas in, speed and safety out."
- **Nest**: "Structure and dependency injection for larger teams."
- **Speed**: "The database is the bottleneck long before the framework is."

## Read more
- [Express 5 migration guide](https://expressjs.com/en/guide/migrating-5.html)
- [NestJS documentation](https://docs.nestjs.com/)
