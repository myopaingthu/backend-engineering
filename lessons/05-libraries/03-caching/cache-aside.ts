import { Redis } from "ioredis";
const redis = new Redis(process.env.REDIS_URL!);
await redis.flushdb();

const database = new Map([["42", { name: "Jazz", available: 10 }]]);
let dbReads = 0;

async function getEvent(id: string) {
  const key = `event:${id}`;
  const hit = await redis.get(key);
  if (hit) return JSON.parse(hit) as { name: string; available: number };
  dbReads++;
  const event = database.get(id)!;
  await redis.set(key, JSON.stringify(event), "EX", 60);
  return event;
}
async function sell(id: string) {
  database.get(id)!.available--; // 1. change the truth
  await redis.del(`event:${id}`); // 2. throw the copy away
}
for (let i = 0; i < 5; i++) await getEvent("42");
console.log("5 reads,", dbReads, "database read");
await sell("42");
console.log("after a sale:", (await getEvent("42")).available, "| database reads:", dbReads);
await redis.quit();
