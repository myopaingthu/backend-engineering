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
