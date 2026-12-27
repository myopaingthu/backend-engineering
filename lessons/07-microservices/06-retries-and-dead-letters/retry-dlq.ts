import { setTimeout as sleep } from "node:timers/promises";
import { freshTopic, kafka, until } from "../02-kafka-hands-on/kafka.ts";

class NonRetryableError extends Error {}
const PAUSES = [0, 20, 60]; // milliseconds here. In OrderFlow: 0, 5 and 30 seconds

const topic = await freshTopic("order.created", 1);
const dlqTopic = await freshTopic("order.created.dlq", 1);
const producer = kafka.producer();
await producer.connect();

let databaseUp = false;
const attempts: Record<string, number> = {};
async function reserveStock(order: { id: string; qty: number }) {
  attempts[order.id] = (attempts[order.id] ?? 0) + 1;
  if (order.qty <= 0) throw new NonRetryableError("quantity must be positive");
  if (order.id === "o2" && attempts["o2"]! < 3) throw new Error("deadlock, try again");
  if (order.id === "o4" && !databaseUp) throw new Error("database is down");
  console.log(`${order.id}: reserved after ${attempts[order.id]} attempt(s)`);
}

async function withRetry(value: string, work: () => Promise<void>) {
  for (const [i, pause] of PAUSES.entries()) {
    await sleep(pause); // with KafkaJS and long pauses: send heartbeats meanwhile
    try { return await work(); } catch (error) {
      const permanent = error instanceof NonRetryableError;
      if (!permanent && i < PAUSES.length - 1) continue;
      const reason = (error as Error).message;
      console.log(`${JSON.parse(value).id}: dead letter after ${i + 1} attempt(s): ${reason}`);
      // If THIS fails, let the error escape. Then the offset is not committed and nothing is lost
      await producer.send({ topic: dlqTopic, messages: [{ value: JSON.stringify({ originalTopic: topic, reason, originalEvent: value }) }] });
      return;
    }
  }
}

let handled = 0;
const consumer = kafka.consumer({ kafkaJS: { groupId: `stock-${topic}`, fromBeginning: true } });
await consumer.connect();
await consumer.subscribe({ topic });
await consumer.run({
  eachMessage: async ({ message }) => {
    const value = String(message.value);
    await withRetry(value, () => reserveStock(JSON.parse(value)));
    handled++;
  },
});
for (const order of [{ id: "o1", qty: 1 }, { id: "o2", qty: 1 }, { id: "o3", qty: 0 }, { id: "o4", qty: 1 }, { id: "o5", qty: 1 }]) {
  await producer.send({ topic, messages: [{ key: order.id, value: JSON.stringify(order) }] });
}
await until(() => handled === 5);

// Later: somebody fixed the database, looks at the dead letters, and replays the ones that can work now
databaseUp = true;
console.log("--- replay");
let looked = 0;
const operator = kafka.consumer({ kafkaJS: { groupId: `operator-${topic}`, fromBeginning: true } });
await operator.connect();
await operator.subscribe({ topic: dlqTopic });
await operator.run({
  eachMessage: async ({ message }) => {
    const letter = JSON.parse(String(message.value));
    if (letter.reason === "database is down") {
      await producer.send({ topic: letter.originalTopic, messages: [{ value: letter.originalEvent }] });
    } else console.log(`discarded: ${letter.originalEvent} (${letter.reason})`);
    looked++;
  },
});
await until(() => looked === 2 && handled === 6);
await Promise.all([consumer.disconnect(), operator.disconnect(), producer.disconnect()]);
