import { logger } from "./logger.ts";

/** Run the steps in order on SIGTERM (deploy) or SIGINT (Ctrl+C), with a hard deadline. */
export function onShutdown(steps: [name: string, run: () => Promise<unknown>][], deadlineMs = 25_000): void {
  let started = false;
  const shutdown = async (signal: string) => {
    if (started) return;
    started = true;
    logger.info({ signal }, "shutting down");
    setTimeout(() => { logger.error("shutdown deadline passed"); process.exit(1); }, deadlineMs).unref();
    for (const [name, run] of steps) {
      await run().catch((err: unknown) => logger.error({ err, step: name }, "shutdown step failed"));
    }
    logger.info("bye");
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
