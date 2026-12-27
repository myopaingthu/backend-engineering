import { freshTopic, kafka, until } from "./kafka.ts";

const topic = await freshTopic("bookings", 2);
const received = { "email A": 0, "email B": 0, analytics: 0 };

async function start(name: keyof typeof received, group: string) {
  const consumer = kafka.consumer({ kafkaJS: { groupId: `${group}-${topic}`, fromBeginning: true } });
  await consumer.connect();
  await consumer.subscribe({ topic });
  await consumer.run({ eachMessage: async () => { received[name]++; } });
  return consumer;
}
const producer = kafka.producer();
await producer.connect();

const a = await start("email A", "email");
const b = await start("email B", "email"); // same group: shares the work with A
const c = await start("analytics", "analytics"); // another group: independent
await until(() => a.assignment().length === 1 && b.assignment().length === 1 && c.assignment().length === 2);

await producer.send({ topic, messages: Array.from({ length: 100 }, (_, i) => ({ key: `booking-${i}`, value: "confirmed" })) });
await until(() => received.analytics === 100 && received["email A"] + received["email B"] === 100);

console.log("analytics alone:", received.analytics);
console.log("email A + B:    ", received["email A"] + received["email B"], "| both did some of it:", received["email A"] > 0 && received["email B"] > 0);
await Promise.all([a, b, c].map((x) => x.disconnect()));
await producer.disconnect();
