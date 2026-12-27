import { Redis } from "ioredis";
const publisher = new Redis(process.env.REDIS_URL!);

async function createServerNode(name: string, users: string[]) {
  const subscriber = publisher.duplicate(); // a subscribed connection can do nothing else
  await subscriber.subscribe("lesson-chat");
  subscriber.on("message", (_channel, text) => users.forEach((u) => console.log(`${name} -> ${u}: ${text}`)));
  return subscriber;
}
const s1 = await createServerNode("server 1", ["ada"]);
const s2 = await createServerNode("server 2", ["bob"]);
await publisher.publish("lesson-chat", "tickets are live");
await new Promise((r) => setTimeout(r, 50));
s1.disconnect(); s2.disconnect(); publisher.disconnect();
