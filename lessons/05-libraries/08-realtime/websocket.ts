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
