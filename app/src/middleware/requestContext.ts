import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";
import { requestContext } from "../lib/context.ts";
import { logger } from "../lib/logger.ts";
import { httpDuration } from "../lib/metrics.ts";

export const requestContextMiddleware: RequestHandler = (req, res, next) => {
  const incoming = req.get("x-request-id");
  const requestId = incoming && /^[\w-]{1,64}$/.test(incoming) ? incoming : randomUUID();
  res.set("x-request-id", requestId);

  const start = process.hrtime.bigint();
  requestContext.run({ requestId }, () => {
    res.on("finish", () => {
      const seconds = Number(process.hrtime.bigint() - start) / 1e9;
      const route = req.route ? `${req.baseUrl}${req.route.path}` : "unmatched";
      httpDuration.observe({ method: req.method, route, status: res.statusCode }, seconds);
      logger.info({ method: req.method, route, status: res.statusCode, ms: Math.round(seconds * 1000) }, "request");
    });
    next();
  });
};
