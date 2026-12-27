import { pino } from "pino";
import { config } from "../config.ts";
import { requestContext } from "./context.ts";

export const logger = pino({
  level: config.LOG_LEVEL,
  // Every line automatically carries the request id of whoever is being served.
  mixin: () => requestContext.getStore() ?? {},
  redact: ["req.headers.authorization", "password", "*.password", "token", "*.refreshToken"],
});
