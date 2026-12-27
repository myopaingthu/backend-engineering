import { Redis } from "ioredis";
const redis = new Redis(process.env.REDIS_URL!);
await redis.del("bookings");
for (const id of [1, 2, 3, 4]) await redis.xadd("bookings", "*", "bookingId", String(id));

// Two groups: each gets ALL messages. Within a group, the members share them
await redis.xgroup("CREATE", "bookings", "email", "0");
await redis.xgroup("CREATE", "bookings", "analytics", "0");
type Reply = [string, [string, string[]][]][] | null;
async function read(group: string, consumer: string, count: number): Promise<string[]> {
  const reply = (await redis.xreadgroup("GROUP", group, consumer, "COUNT", count, "STREAMS", "bookings", ">")) as Reply;
  const messages = reply?.[0]?.[1] ?? [];
  for (const [id] of messages) await redis.xack("bookings", group, id); // "done". Without it, the message stays pending
  return messages.map(([, fields]) => fields[1]!);
}
console.log("email worker A:  ", await read("email", "A", 2));
console.log("email worker B:  ", await read("email", "B", 2));
console.log("analytics:       ", await read("analytics", "A", 10));

// Next year: a new group reads the entire history
await redis.xgroup("CREATE", "bookings", "loyalty", "0");
console.log("new loyalty team:", await read("loyalty", "A", 10));
await redis.quit();
