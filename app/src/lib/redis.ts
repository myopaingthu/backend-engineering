import { Redis } from "ioredis";
import { config } from "../config.ts";
import { logger } from "./logger.ts";

function connect(name: string, options: { maxRetriesPerRequest: number | null }): Redis {
  const client = new Redis(config.REDIS_URL, { connectionName: name, ...options });
  client.on("error", (err) => logger.warn({ err: err.message, client: name }, "redis error"));
  return client;
}

/** Cache, rate limits, publish. Fails fast (1 retry), so a Redis outage cannot hang requests. */
export const redis = connect("commands", { maxRetriesPerRequest: 1 });

/** BullMQ workers block on Redis and must wait through a reconnect: that is what null means. */
export const queueConnection = connect("bullmq", { maxRetriesPerRequest: null });

/** A subscribed connection cannot run other commands, so every subscriber gets its own. */
export const createSubscriber = () => connect("subscriber", { maxRetriesPerRequest: null });
