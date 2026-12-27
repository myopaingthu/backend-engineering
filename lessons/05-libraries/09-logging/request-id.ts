import { AsyncLocalStorage } from "node:async_hooks";
import { pino } from "pino";

const context = new AsyncLocalStorage<{ requestId: string }>();
const logger = pino({
  base: undefined, timestamp: false,
  formatters: { level: (label) => ({ level: label }) },
  mixin: () => context.getStore() ?? {}, // called for every line
});
async function reserveSeat() {
  await new Promise((r) => setTimeout(r, 5));
  logger.info("seat reserved"); // knows nothing about requests
}
await Promise.all(["r-1", "r-2"].map((requestId) => context.run({ requestId }, reserveSeat)));
