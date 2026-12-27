import { createServer } from "node:http";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import type { AddressInfo } from "node:net";

let shuttingDown = false;
const server = createServer(async (req, res) => {
  if (req.url === "/readyz") { res.statusCode = shuttingDown ? 503 : 200; res.end(); return; }
  await sleep(100); // a slow request
  res.end("finished properly");
});
server.listen(0);
await once(server, "listening");
const base = `http://localhost:${(server.address() as AddressInfo).port}`;

async function shutdown() {
  shuttingDown = true;
  console.log("readyz during drain:", (await fetch(`${base}/readyz`)).status);
  await sleep(20); // in production about 5 seconds: the load balancer looks elsewhere
  const closed = new Promise<void>((resolve) => server.close(() => resolve()));
  server.closeIdleConnections(); // keep-alive connections without a request
  await closed;
  console.log("all requests finished, now close the database pool");
}

const slowRequest = fetch(base).then((r) => r.text()); // in progress...
await sleep(20);
const stopping = shutdown(); // ...when the signal comes
console.log("the slow request:", await slowRequest);
await stopping;
await fetch(base).catch(() => console.log("new requests: refused"));
