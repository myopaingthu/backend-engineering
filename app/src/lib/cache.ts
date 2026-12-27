import { redis } from "./redis.ts";
import { logger } from "./logger.ts";
import { cacheRequests } from "./metrics.ts";

/** What a value looks like after a trip through JSON: dates become strings. */
export type Jsonified<T> = T extends Date ? string
  : T extends (infer U)[] ? Jsonified<U>[]
  : T extends object ? { [K in keyof T]: Jsonified<T[K]> }
  : T;

const inFlight = new Map<string, Promise<unknown>>();

/**
 * Cache-aside with two protections:
 *  - single flight: 500 simultaneous misses in this process make one database query
 *  - TTL jitter: keys written together do not all expire together
 * If Redis is down we fall through to the loader: a cache outage must not be an API outage.
 */
export async function cached<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<Jsonified<T>> {
  const hit = await redis.get(key).catch(() => null);
  if (hit !== null) {
    cacheRequests.inc({ result: "hit" });
    return JSON.parse(hit) as Jsonified<T>;
  }
  const running = inFlight.get(key);
  if (running) {
    cacheRequests.inc({ result: "shared" });
    return running as Promise<Jsonified<T>>;
  }
  cacheRequests.inc({ result: "miss" });
  const promise = (async () => {
    const value = await load();
    const ttl = Math.ceil(ttlSeconds * (0.9 + Math.random() * 0.2));
    const json = JSON.stringify(value);
    await redis.set(key, json, "EX", ttl).catch((err: Error) =>
      logger.warn({ err: err.message, key }, "cache write failed"));
    return JSON.parse(json) as Jsonified<T>; // same shape on a miss as on a hit
  })().finally(() => inFlight.delete(key));
  inFlight.set(key, promise);
  return promise;
}

export async function invalidate(...keys: string[]): Promise<void> {
  await redis.del(...keys).catch((err: Error) => logger.warn({ err: err.message, keys }, "invalidate failed"));
}
