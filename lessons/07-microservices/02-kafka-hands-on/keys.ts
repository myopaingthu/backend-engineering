import { freshTopic, kafka, until } from "./kafka.ts";

const topic = await freshTopic("orders", 3);
const producer = kafka.producer();
await producer.connect();

// Three orders, mixed. The key is the order id
const events = [["order-1", "created"], ["order-2", "created"], ["order-1", "paid"], ["order-3", "created"], ["order-2", "cancelled"], ["order-1", "shipped"]];
for (const [key, value] of events) await producer.send({ topic, messages: [{ key: key!, value: value! }] });

const consumer = kafka.consumer({ kafkaJS: { groupId: `demo-${topic}`, fromBeginning: true } });
await consumer.connect();
await consumer.subscribe({ topic });
const seen = new Map<string, { partitions: Set<number>; values: string[] }>();
let count = 0;
await consumer.run({
  eachMessage: async ({ partition, message }) => {
    const key = String(message.key);
    const entry = seen.get(key) ?? { partitions: new Set(), values: [] };
    entry.partitions.add(partition);
    entry.values.push(String(message.value));
    seen.set(key, entry);
    count++;
  },
});
await until(() => count === events.length);
for (const [key, { partitions, values }] of [...seen].sort()) {
  console.log(`${key}: ${partitions.size} partition, in order: ${values.join(" -> ")}`);
}
await consumer.disconnect();
await producer.disconnect();
