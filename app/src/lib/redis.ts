import { Redis, type RedisOptions } from "ioredis";
import { config } from "../config.ts";
import { logger } from "./logger.ts";

function connect(name: string, options: RedisOptions): Redis {
  const client = new Redis(config.REDIS_URL, { connectionName: name, ...options });
  client.on("error", (err) => logger.warn({ err: err.message, client: name }, "redis error"));
  return client;
}

/**
 * Cache, rate limits, publish. When Redis is away, a command must fail at once and not wait for
 * the reconnect: by default ioredis would queue it, and every request would hang with it.
 */
export const redis = connect("commands", { enableOfflineQueue: false, commandTimeout: 500, maxRetriesPerRequest: 0 });

/** BullMQ workers block on Redis and must wait through a reconnect: that is what null means. */
export const queueConnection = connect("bullmq", { maxRetriesPerRequest: null });

/** A subscribed connection cannot run other commands, so every subscriber gets its own. */
export const createSubscriber = () => connect("subscriber", { maxRetriesPerRequest: null });
