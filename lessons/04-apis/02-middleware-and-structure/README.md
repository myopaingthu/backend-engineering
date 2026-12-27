---
title: "Middleware and project structure"
summary: "How a request walks through your app, one error handler for everything, and where each kind of code belongs."
minutes: 25
asked: often
---

# 4.2 Middleware and project structure

Think of an airport. You pass the ticket check, then security, then the gate. Each station can let you pass, add a stamp, or send you back. **Middleware** functions are these stations. Each gets the request, the response and `next`.

```ts file=middleware.ts
import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import supertest from "supertest";

const trail: string[] = [];
const station = (name: string): RequestHandler => (_req, res, next) => {
  trail.push(`in ${name}`);
  res.on("finish", () => trail.push(`finish ${name}`)); // after the response was sent
  next(); // without this line, the request hangs forever
};
const requireKey: RequestHandler = (req, res, next) => {
  if (req.get("x-key") !== "secret") { res.status(401).json({ error: "who are you?" }); return; }
  next();
};

const app = express();
app.use(station("logger")); // for every route below this line
app.get("/public", (_req, res) => { res.json("hello"); });
app.use(requireKey); // only for routes below this line
app.get("/private", station("extra"), (_req, res) => { trail.push("handler"); res.json("secret plans"); });
app.get("/broken", async () => { throw new Error("database password is hunter2"); });

// FOUR parameters make it an error handler. It must come last
const onError: ErrorRequestHandler = (error, _req, res, _next) => {
  trail.push(`logged: ${(error as Error).message}`);
  res.status(500).json({ error: "Something went wrong" }); // never send the real message
};
app.use(onError);

const api = supertest(app);
console.log("public ", (await api.get("/public")).status);
console.log("private", (await api.get("/private")).status, "without a key");
trail.length = 0;
console.log("private", (await api.get("/private").set("x-key", "secret")).status, "with a key", trail);
trail.length = 0;
console.log("broken ", (await api.get("/broken").set("x-key", "secret")).body, trail[1]);
```
```text output="node middleware.ts"
public  200
private 401 without a key
private 200 with a key [ 'in logger', 'in extra', 'handler', 'finish logger', 'finish extra' ]
broken  { error: 'Something went wrong' } logged: database password is hunter2
```

**Order is everything.** Middleware runs in the order you add it. A sensible order: request id and logging → security headers → body parser with a size limit → authentication → rate limit → routes → 404 → error handler.

## One error handler

Do not write `try/catch` in every route. Services throw errors that describe the problem (`new AppError(409, "sold_out", ...)`). One place at the end translates them into HTTP. The body follows a standard, **Problem Details** (RFC 9457):

```json
{ "type": "https://example.com/errors/sold_out", "title": "Not enough tickets left", "status": 409, "code": "sold_out" }
```

The `code` is for programs and never changes. The `title` is for humans and may.

## Layers: who knows what

```text
routes      HTTP only: parse input, call the service, choose the status code
   |
service     the rules: "at most 6 tickets", "a hold lasts 5 minutes". Knows nothing about HTTP
   |
repository  the SQL. Knows nothing about rules
```

Why separate? You can call the service from a queue worker or a script as well. You can test rules without HTTP. And when you read a file, you know what to expect.

Keep it honest: for a simple "read a row and return it", a service that only forwards the call adds nothing. TicketRush lets the route call the repository directly in that case.

## Folders by feature

```text
by type (gets hard to follow)       by feature (scales well)
  controllers/                        modules/
    events.ts  bookings.ts              events/    routes, service, repository
  services/                             bookings/  routes, service
    events.ts  bookings.ts              auth/      routes, service, tokens
```

With folders by feature, a change to bookings touches one folder. If you ever split the system, each folder is a candidate for its own service.

## Build the app without starting it

Export `createApp()` and call `listen` in a different file. Tests can then use the app without a port, as `supertest(app)` does above.

## In TicketRush
[`app.ts`](../../../app/src/app.ts) shows the whole chain on one screen, [`server.ts`](../../../app/src/server.ts) starts it, and the [error handler](../../../app/src/middleware/errorHandler.ts) handles every failure.

## Interview questions

### What is middleware?
A function between the request and the handler. It can read or change the request, end the response, or pass control with `next()`. Typical uses: logging, authentication, body parsing, rate limiting.

### How do you handle errors in Express?
Services throw typed errors. An error middleware with four parameters, registered last, maps them to a status and a problem+json body, logs unexpected ones with details, and hides those details from the client. In Express 5, rejected async handlers get there automatically.

### How do you structure a Node backend?
By feature, with thin routes, services for business rules, and repositories for data access. Dependencies point inwards: the service does not know Express. The app is created separately from the server start, so it can be tested.

### What happens if you forget next()?
The request hangs until the client gives up, because nobody sends a response and nobody passes it on.

## Exercises

### Timing middleware
Log method, path, status and duration of every request.
<details>
<summary>Show the answer</summary>

```ts
const timing: RequestHandler = (req, res, next) => {
  const start = performance.now();
  res.on("finish", () => console.log(req.method, req.originalUrl, res.statusCode, `${(performance.now() - start).toFixed(1)}ms`));
  next();
};
```
The `finish` event is needed because the status is not known yet when the middleware runs.

</details>

### What is wrong?
```ts
app.use(errorHandler);
app.use("/events", eventRoutes);
```
<details>
<summary>Show the answer</summary>

The error handler comes before the routes, so it never sees their errors. It must be last.

</details>

## One-liners
- **Middleware**: "A chain of functions, and order is everything."
- **Errors**: "Services throw meaning, one handler translates it to HTTP."
- **Layers**: "Routes know HTTP, services know rules, repositories know SQL."

## Read more
- [Express: Using middleware](https://expressjs.com/en/guide/using-middleware.html)
- [RFC 9457: Problem Details](https://www.rfc-editor.org/rfc/rfc9457)
