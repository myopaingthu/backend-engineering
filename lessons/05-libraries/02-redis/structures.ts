import { Redis } from "ioredis";
const redis = new Redis(process.env.REDIS_URL!);
await redis.flushdb();

// String: cache entries, counters, flags
await redis.set("event:42", JSON.stringify({ name: "Jazz" }), "EX", 60); // expires in 60 s
console.log("string:", JSON.parse((await redis.get("event:42"))!).name, "| seconds left:", await redis.ttl("event:42"));
console.log("counter:", await redis.incr("visits"), await redis.incr("visits"));

// Hash: one object with fields
await redis.hset("user:1", { name: "Ada", city: "London" });
console.log("hash:", await redis.hget("user:1", "city"));

// Set: unique members
await redis.sadd("online", "ada", "bob", "ada");
console.log("set:", await redis.scard("online"), "members");

// Sorted set: members with a score. Rankings, time windows, delayed jobs
await redis.zadd("top-sellers", 120, "Jazz", 340, "Rock", 95, "Opera");
console.log("sorted set:", await redis.zrevrange("top-sellers", 0, 1, "WITHSCORES"));

// List: a simple queue
await redis.rpush("jobs", "a", "b");
console.log("list:", await redis.lpop("jobs"));
await redis.quit();
