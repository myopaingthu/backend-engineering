import { Redis } from "ioredis";
import { RateLimiterMemory, RateLimiterRedis, RateLimiterRes } from "rate-limiter-flexible";

const redis = new Redis(process.env.REDIS_URL!);
await redis.flushdb();
const limiter = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: "login",
  points: 5, // attempts
  duration: 60, // seconds
  blockDuration: 300, // after that: five minutes of nothing
  insuranceLimiter: new RateLimiterMemory({ points: 5, duration: 60 }), // if Redis is down
});

for (let attempt = 1; attempt <= 7; attempt++) {
  const answer = await limiter.consume("ada@x.dev").then(
    (r) => `ok, ${r.remainingPoints} left`,
    (r: RateLimiterRes) => `429, retry after ${Math.ceil(r.msBeforeNext / 1000)}s`);
  console.log(attempt, answer);
}
await redis.quit();
