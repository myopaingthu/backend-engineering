import { once } from "node:events";
import { createServer } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import { createApp, lifecycle } from "./app.ts";
import { config } from "./config.ts";
import { pool } from "./db/pool.ts";
import { logger } from "./lib/logger.ts";
import { queueConnection, redis } from "./lib/redis.ts";
import { onShutdown } from "./lib/shutdown.ts";
import { attachRealtime } from "./realtime.ts";

const server = createServer(createApp());
const closeRealtime = await attachRealtime(server);
server.listen(config.PORT);
await once(server, "listening");
logger.info({ port: config.PORT }, "TicketRush API is listening");

onShutdown([
  // 1. Fail readiness first and wait, so the load balancer stops sending new requests.
  ["drain", async () => { lifecycle.shuttingDown = true; await sleep(config.NODE_ENV === "production" ? 5_000 : 0); }],
  ["websockets", closeRealtime],
  // 2. Stop accepting connections, let running requests finish.
  ["http", () => new Promise<void>((resolve) => { server.close(() => resolve()); server.closeIdleConnections(); })],
  // 3. Only now close what those requests were using.
  ["postgres", () => pool.end()],
  ["redis", () => Promise.all([redis.quit(), queueConnection.quit()])],
]);
