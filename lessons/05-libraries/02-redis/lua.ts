import { Redis } from "ioredis";
const redis = new Redis(process.env.REDIS_URL!);
await redis.flushdb();

// Wrong: get and set are two steps, and others get in between
async function naive(): Promise<boolean> {
  const n = Number((await redis.get("naive")) ?? 0);
  if (n >= 10) return false;
  await redis.set("naive", n + 1);
  return true;
}
// Right: one atomic script
const script = `
  local n = redis.call('INCR', KEYS[1])
  if n == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[2]) end
  return n <= tonumber(ARGV[1]) and 1 or 0`;
const atomic = async () => (await redis.eval(script, 1, "atomic", 10, 60_000)) === 1;

const allowed = async (fn: () => Promise<boolean>) =>
  (await Promise.all(Array.from({ length: 100 }, fn))).filter(Boolean).length;
console.log("limit 10, naive let through more than 10:", (await allowed(naive)) > 10);
console.log("limit 10, atomic let through:", await allowed(atomic));
await redis.quit();
