import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";

const seenIds = new Set<string>();
async function service(data: object, delayMs = 0): Promise<{ url: string; server: Server }> {
  const server = createServer((req, res) => {
    seenIds.add(String(req.headers["x-correlation-id"]));
    setTimeout(() => res.end(JSON.stringify(data)), delayMs);
  });
  server.listen(0);
  await once(server, "listening");
  return { url: `http://localhost:${(server.address() as AddressInfo).port}`, server };
}
const orders = await service({ id: "42", status: "PICKING_CREATED" });
const stock = await service({ free: 17 });
const delivery = await service({ rider: "Rider A" }, 2_000); // in trouble today

async function call(url: string, correlationId: string, timeoutMs = 200): Promise<unknown> {
  const res = await fetch(url, { headers: { "x-correlation-id": correlationId }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.json();
}

/** GET /order-page/42 */
async function orderPage() {
  const correlationId = randomUUID(); // or the one that came with the request
  const optional = (p: Promise<unknown>) => p.catch((e: Error) => ({ unavailable: e.name }));
  const [order, stockInfo, deliveryInfo] = await Promise.all([
    call(orders.url, correlationId), // necessary: if this fails, the page fails
    optional(call(stock.url, correlationId)), // nice to have
    optional(call(delivery.url, correlationId)),
  ]);
  return { order, stock: stockInfo, delivery: deliveryInfo };
}
const start = Date.now();
console.log(await orderPage());
console.log("fast in spite of the slow service:", Date.now() - start < 600, "| one id in all services:", seenIds.size === 1);
for (const s of [orders, stock, delivery]) { s.server.closeAllConnections(); s.server.close(); }
