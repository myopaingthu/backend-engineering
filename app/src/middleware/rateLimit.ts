import type { Request, RequestHandler, Response } from "express";
import { RateLimiterMemory, RateLimiterRedis, RateLimiterRes } from "rate-limiter-flexible";
import { config } from "../config.ts";
import { AppError } from "../lib/errors.ts";
import { redis } from "../lib/redis.ts";

function createLimiter(keyPrefix: string, points: number, duration: number) {
  return new RateLimiterRedis({
    storeClient: redis, // shared by every instance of the app
    keyPrefix,
    points,
    duration,
    // If Redis is unreachable, count in memory instead: weaker, but not wide open and not down.
    insuranceLimiter: new RateLimiterMemory({ keyPrefix, points, duration }),
  });
}

async function consume(limiter: RateLimiterRedis, key: string, res: Response): Promise<void> {
  try {
    const state = await limiter.consume(key);
    res.set("RateLimit-Limit", String(limiter.points));
    res.set("RateLimit-Remaining", String(state.remainingPoints));
  } catch (rejected) {
    if (!(rejected instanceof RateLimiterRes)) throw rejected;
    res.set("Retry-After", String(Math.ceil(rejected.msBeforeNext / 1000)));
    throw new AppError(429, "rate_limited", "Too many requests, slow down");
  }
}

const api = createLimiter("rl:api", config.RATE_LIMIT_PER_MINUTE, 60);
const loginByIp = createLimiter("rl:login:ip", 20, 60);
const loginByAccount = createLimiter("rl:login:acct", 5, 15 * 60);

const clientKey = (req: Request) => (req.user ? `u:${req.user.id}` : `ip:${req.ip}`);

export const apiRateLimit: RequestHandler = async (req, res, next) => {
  await consume(api, clientKey(req), res);
  next();
};

/** Limit by IP (one machine, many accounts) and by account (many machines, one account). */
export const loginRateLimit: RequestHandler = async (req, res, next) => {
  await consume(loginByIp, req.ip ?? "unknown", res);
  const email = typeof req.body?.email === "string" ? req.body.email.toLowerCase() : "";
  if (email) await consume(loginByAccount, email, res);
  next();
};
