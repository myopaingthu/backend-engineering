import { pino } from "pino";

const logger = pino({
  base: undefined, timestamp: false, // shortened for this lesson. Keep both in production
  formatters: { level: (label) => ({ level: label }) },
  redact: ["password", "*.token", "req.headers.authorization"],
});
logger.info({ bookingId: "42", ms: 35 }, "booking created");
logger.debug("not printed: the level is info");
logger.warn({ user: { id: "7", token: "abc" }, password: "hunter2" }, "strange login");
logger.error({ err: Object.assign(new Error("card declined"), { stack: "Error: card declined\n    at pay (...)" }) }, "payment failed");
