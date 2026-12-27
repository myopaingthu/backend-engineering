import express, { type Express } from "express";
import helmet from "helmet";
import { config } from "./config.ts";
import { pool } from "./db/pool.ts";
import { registry } from "./lib/metrics.ts";
import { redis } from "./lib/redis.ts";
import { authenticate } from "./middleware/auth.ts";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.ts";
import { apiRateLimit } from "./middleware/rateLimit.ts";
import { requestContextMiddleware } from "./middleware/requestContext.ts";
import { authRoutes } from "./modules/auth/routes.ts";
import { bookingRoutes } from "./modules/bookings/routes.ts";
import { eventRoutes } from "./modules/events/routes.ts";

export const lifecycle = { shuttingDown: false };

/** Builds the app without starting it, so tests can use it without opening a port. */
export function createApp(): Express {
  const app = express();
  app.set("trust proxy", config.TRUST_PROXY_HOPS);

  // Liveness: is the process alive? Never check the database here, or a database
  // outage makes the orchestrator restart every healthy instance.
  app.get("/healthz", (_req, res) => { res.json({ status: "ok" }); });
  // Readiness: should the load balancer send traffic here right now?
  app.get("/readyz", async (_req, res) => {
    const checks = await Promise.allSettled([pool.query("SELECT 1"), redis.ping()]);
    const [database, cache] = checks.map((c) => c.status === "fulfilled");
    // Redis is optional for serving (cache and limits have fallbacks), the database is not.
    res.status(database && !lifecycle.shuttingDown ? 200 : 503).json({ database, cache, ...lifecycle });
  });
  // In production, expose this on a private port or restrict it at the proxy.
  app.get("/metrics", async (_req, res) => { res.type(registry.contentType).send(await registry.metrics()); });

  // Order matters: each request walks down this list.
  app.use(requestContextMiddleware);
  app.use(helmet());
  app.use(express.json({ limit: "100kb" }));
  app.use(authenticate);
  app.use(apiRateLimit);
  app.use("/v1/auth", authRoutes);
  app.use("/v1/events", eventRoutes);
  app.use("/v1/bookings", bookingRoutes);
  app.use(notFoundHandler);
  app.use(errorHandler); // last: it catches what everything above throws
  return app;
}
