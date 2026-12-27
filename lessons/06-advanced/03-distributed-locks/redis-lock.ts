import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { Redis } from "ioredis";
const redis = new Redis(process.env.REDIS_URL!);
await redis.del("lock:import");

async function acquire(name: string, ttlMs: number): Promise<string | null> {
  const token = randomUUID();
  // NX: only if it does not exist. PX: expires, so a crashed owner cannot block everyone forever
  return (await redis.set(`lock:${name}`, token, "PX", ttlMs, "NX")) === "OK" ? token : null;
}
// Delete only MY lock. Compare and delete must be one step, therefore Lua
const release = (name: string, token: string) =>
  redis.eval("if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0", 1, `lock:${name}`, token);

const results = await Promise.all([1, 2, 3].map(async (server) => {
  const token = await acquire("import", 1_000);
  if (!token) return `server ${server}: someone else is on it`;
  await sleep(20); // the work
  await release("import", token);
  return `server ${server}: did the import`;
}));
console.log(results.filter((r) => r.includes("did")).length, "server worked,", results.filter((r) => r.includes("else")).length, "skipped");

// Why the token matters
const a = (await acquire("import", 30))!; // A works too long...
await sleep(50); // ...and its lock expires
const b = await acquire("import", 1_000); // B gets the lock
console.log("A tries to release B's lock:", await release("import", a), "| B still has it:", (await redis.get("lock:import")) === b);
await redis.quit();
