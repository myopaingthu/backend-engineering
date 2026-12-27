---
title: "HTTP from scratch"
summary: "Build a small server without a framework, and see what frameworks do for you."
minutes: 25
asked: sometimes
---

# 3.7 HTTP from scratch

HTTP is a conversation in text. The client sends a request: a **method**, a **path**, **headers** and maybe a **body**. The server answers with a **status code**, headers and maybe a body.

```text
POST /v1/bookings HTTP/1.1            <- method, path
Host: api.example.com                 <- headers
Content-Type: application/json
                                      <- empty line
{"eventId":"42","quantity":2}         <- body

HTTP/1.1 201 Created                  <- status
Content-Type: application/json

{"id":"7","status":"held"}
```

Writing a server with only `node:http` shows what Express and Fastify do for you:

```js file=server.js
import { createServer } from "node:http";
import { once } from "node:events";

const bookings = [];

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) { // the request body is a stream
    size += chunk.length;
    if (size > 100_000) throw Object.assign(new Error("too large"), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw Object.assign(new Error("invalid JSON"), { status: 400 }); }
}
const send = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

export const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const match = url.pathname.match(/^\/bookings\/(\d+)$/);

    if (req.method === "POST" && url.pathname === "/bookings") {
      const booking = { id: bookings.length + 1, ...(await readJson(req)) };
      bookings.push(booking);
      return send(res, 201, booking);
    }
    if (req.method === "GET" && match) {
      const booking = bookings[Number(match[1]) - 1];
      return booking ? send(res, 200, booking) : send(res, 404, { error: "not found" });
    }
    send(res, 404, { error: "no such route" });
  } catch (error) {
    send(res, error.status ?? 500, { error: error.status ? error.message : "internal error" });
  }
});

// Try it
server.listen(0);
await once(server, "listening");
const base = `http://localhost:${server.address().port}`;
const call = async (method, path, body) => {
  const res = await fetch(base + path, { method, body });
  console.log(method, path, "->", res.status, await res.text());
};
await call("POST", "/bookings", '{"event":"Jazz"}');
await call("GET", "/bookings/1");
await call("GET", "/bookings/99");
await call("POST", "/bookings", "{broken");
server.close();
```
```text output="node server.js"
POST /bookings -> 201 {"id":1,"event":"Jazz"}
GET /bookings/1 -> 200 {"id":1,"event":"Jazz"}
GET /bookings/99 -> 404 {"error":"not found"}
POST /bookings -> 400 {"error":"invalid JSON"}
```

Routing, reading the body with a limit, JSON, and one place for errors: that is what a framework gives you, tested and faster.

## Status codes you must know

| Code | Meaning |
| --- | --- |
| 200, 201, 202, 204 | ok, created, accepted for later, ok without a body |
| 301, 304, 307 | moved, not changed (use your cache), temporary redirect |
| 400, 401, 403, 404 | bad input, not logged in, not allowed, not found |
| 409, 422, 429 | conflict, understood but invalid, too many requests |
| 500, 502, 503, 504 | our bug, bad answer from a server behind us, unavailable, timeout behind us |

401 versus 403: with 401, "who are you?". With 403, "I know who you are, and no".

## Keep-alive: do not call again for every sentence

Opening a connection costs one round trip for TCP, and at least one more for TLS. **Keep-alive** keeps the connection open for the next request. Node's `fetch` does this for you.

One classic production bug: the load balancer keeps idle connections for 60 seconds, but Node closes them earlier. Now and then a request is sent on a connection that Node is just closing, and the user sees a random 502. Fix: make `server.keepAliveTimeout` a little *longer* than the idle timeout of the load balancer.

## Timeouts protect the server

A client may open a connection and send one byte per minute, hundreds of times. This attack is called Slowloris. Node limits it with `server.headersTimeout` and `server.requestTimeout`, which have safe defaults. Do not set them to 0.

## Interview questions

### What does a web framework do on top of node:http?
Routing with parameters, a middleware chain, body parsing with limits, error handling, and helpers for responses. The base is the same `http` server.

### What is keep-alive?
Reusing one TCP connection for several requests. It saves the cost of new handshakes. Behind a load balancer, the application's keep-alive timeout should be longer than the balancer's, or you get occasional 502 errors.

### HTTP/1.1 versus HTTP/2 and HTTP/3?
HTTP/1.1 handles one request at a time per connection. HTTP/2 sends many at once over one connection and compresses headers. HTTP/3 does that over QUIC, based on UDP, so one lost packet does not stop the others. Usually the load balancer or CDN speaks 2 and 3 to browsers, and HTTP/1.1 to Node.

### Which methods are safe, and which are idempotent?
GET and HEAD are safe: they change nothing. GET, HEAD, PUT and DELETE are idempotent: repeating them gives the same state. POST is neither, so a retry needs an idempotency key.

### 401 or 403?
401 when the credentials are missing or invalid. 403 when the user is known but not allowed. To hide that something exists at all, answer 404.

## Exercises

### Add DELETE
Add `DELETE /bookings/:id` to the server. Which status codes?
<details>
<summary>Show the answer</summary>

204 without a body when it was deleted, 404 when it does not exist. Some APIs answer 204 in both cases, because the result is the same: it is gone.

</details>

## One-liners
- **HTTP**: "A request is a method, a path, headers and a body; a response is a status, headers and a body."
- **Keep-alive**: "Reuse connections, and let Node's idle timeout outlive the load balancer's."
- **401/403**: "401 is who are you, 403 is no."

## Read more
- [MDN: HTTP overview](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Overview)
