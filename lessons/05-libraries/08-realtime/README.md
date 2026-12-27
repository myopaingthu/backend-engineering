---
title: "Real time: polling, SSE and WebSocket"
summary: "Push data to users, keep dead connections out, and scale to more than one server."
minutes: 30
asked: often
needs: redis
---

# 5.8 Real time: polling, SSE and WebSocket

With normal HTTP, the client asks and the server answers. The server cannot start a conversation. For live ticket counts or chat, we need another way.

| Technique | How | Use for |
| --- | --- | --- |
| **Polling** | ask every few seconds | simple dashboards. Often good enough! |
| **SSE** (server-sent events) | one HTTP response that never ends | notifications, progress, AI text streaming |
| **WebSocket** | a two-way line | chat, games, shared editing |

Polling is like calling the shop every hour: "is my order ready?". With SSE, the shop calls you. With WebSocket, you stay on the phone together.

## SSE: the underrated one

It is normal HTTP with a simple text format. The browser's `EventSource` reconnects by itself.

```ts file=sse.ts
import { createServer } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";

const server = createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
  let left = 3;
  const timer = setInterval(() => {
    res.write(`id: ${left}\nevent: tickets\ndata: ${JSON.stringify({ left })}\n\n`); // the empty line ends a message
    if (--left === 0) { clearInterval(timer); res.end(); }
  }, 20);
  req.on("close", () => clearInterval(timer)); // user gone: stop, or it leaks
});
server.listen(0);
await once(server, "listening");

// In a browser: new EventSource("/live").addEventListener("tickets", (e) => ...)
const res = await fetch(`http://localhost:${(server.address() as AddressInfo).port}`);
for await (const chunk of res.body!.pipeThrough(new TextDecoderStream())) console.log(chunk.trim().split("\n").at(-1));
server.close();
```
```text output="node sse.ts"
data: {"left":3}
data: {"left":2}
data: {"left":1}
```

## WebSocket

It starts as an HTTP request with `Upgrade: websocket`. After status 101, the same connection carries messages in both directions.

```ts file=websocket.ts
import { WebSocket, WebSocketServer } from "ws";
import { once } from "node:events";
import type { AddressInfo } from "node:net";

const wss = new WebSocketServer({ port: 0, maxPayload: 10_000 }); // limit the message size
await once(wss, "listening");
const url = `ws://localhost:${(wss.address() as AddressInfo).port}`;

wss.on("connection", (socket) => {
  socket.on("message", (raw) => {
    const { text } = JSON.parse(String(raw)) as { text: string }; // in real code: validate with Zod
    for (const client of wss.clients) if (client.readyState === WebSocket.OPEN) client.send(text);
  });
  socket.on("error", () => socket.terminate());
});

const [ada, bob] = [new WebSocket(url), new WebSocket(url)];
await Promise.all([once(ada, "open"), once(bob, "open")]);
const bobHears = once(bob, "message");
ada.send(JSON.stringify({ text: "hello everyone" }));
console.log("bob received:", String((await bobHears)[0]));
ada.close(); bob.close(); wss.close();
```
```text output="node websocket.ts"
bob received: hello everyone
```

## What the demo leaves out

- **Dead connections.** A phone in a tunnel never says goodbye. Send a `ping` every 30 seconds, and drop whoever did not answer with `pong` (heartbeat).
- **Slow clients.** `socket.send` puts data into memory. Look at `socket.bufferedAmount`, and skip or drop clients that do not keep up.
- **Login.** Browsers cannot set an `Authorization` header on WebSockets. Use the session cookie *and check the `Origin` header*, or a short-lived one-time ticket fetched by HTTP. Do not put long-lived tokens into the URL, because URLs are logged.
- **Reconnecting.** With backoff and jitter. After a server restart, 50,000 clients would otherwise return in the same second. And the client must catch up on what it missed.

**Socket.IO** adds rooms, reconnection, acknowledgements and fallbacks, but needs its own client. **ws** is a plain WebSocket.

## More than one server

Ada is connected to server 1, Bob to server 2. Server 1 does not know Bob. The usual solution: each server publishes messages to **Redis pub/sub**, all servers subscribe, and each forwards to its own clients.

```ts file=two-servers.ts
import { Redis } from "ioredis";
const publisher = new Redis(process.env.REDIS_URL!);

async function createServerNode(name: string, users: string[]) {
  const subscriber = publisher.duplicate(); // a subscribed connection can do nothing else
  await subscriber.subscribe("lesson-chat");
  subscriber.on("message", (_channel, text) => users.forEach((u) => console.log(`${name} -> ${u}: ${text}`)));
  return subscriber;
}
const s1 = await createServerNode("server 1", ["ada"]);
const s2 = await createServerNode("server 2", ["bob"]);
await publisher.publish("lesson-chat", "tickets are live");
await new Promise((r) => setTimeout(r, 50));
s1.disconnect(); s2.disconnect(); publisher.disconnect();
```
```text output="node two-servers.ts" volatile
server 2 -> bob: tickets are live
server 1 -> ada: tickets are live
```

Socket.IO does this with its Redis adapter.

## In TicketRush
[`realtime.ts`](../../../app/src/realtime.ts) has heartbeats, a buffer limit, a payload limit, and Redis fan-out. The worker publishes the new ticket count after each booking.

## Interview questions

### WebSocket versus SSE?
SSE is one-way over normal HTTP, reconnects automatically, and is simple to run. WebSocket is two-way with its own protocol. If only the server sends, I choose SSE. For chat or games, WebSocket.

### How do you scale WebSockets?
Connections are tied to one server, so servers exchange messages through Redis pub/sub or a broker. The load balancer must support long connections. With Socket.IO's polling fallback, it also needs sticky sessions. On deployment, I close connections gradually, and clients reconnect with jitter.

### How do you detect dead connections?
With heartbeats: ping regularly, and terminate if there was no pong since the last one. TCP alone may take many minutes to notice.

### How do you authenticate a WebSocket?
During the handshake: a cookie plus an Origin check, or a one-time ticket. Then I check permissions for each room the client wants to join, and close the connection when the session ends.

### Is polling always bad?
No. For data that changes slowly, with few users, asking every 10 seconds is simple, cacheable and robust. I start there if the requirements allow it.

## Exercises

### Upload progress
A user starts a report that takes a minute. Show progress. Which technique, and where does the progress come from?
<details>
<summary>Show the answer</summary>

SSE. The worker calls `job.updateProgress(40)`, BullMQ publishes an event, and the API forwards it to the open response. Polling `GET /jobs/:id` every two seconds is a fine first version.

</details>

## One-liners
- **Choice**: "Server to client: SSE. Both ways: WebSocket. Slow data: polling."
- **Scale**: "Servers share messages through Redis pub/sub."
- **Heartbeat**: "No pong, no connection."
- **Reconnect**: "With jitter, or a restart becomes an attack."

## Read more
- [MDN: Server-sent events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events)
