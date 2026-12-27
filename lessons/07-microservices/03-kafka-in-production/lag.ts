import { freshTopic, kafka, until } from "../02-kafka-hands-on/kafka.ts";

const topic = await freshTopic("clicks", 1);
const groupId = `report-${topic}`;
const producer = kafka.producer();
await producer.connect();
await producer.send({ topic, messages: Array.from({ length: 50 }, (_, i) => ({ value: String(i) })) });

const consumer = kafka.consumer({ kafkaJS: { groupId, fromBeginning: true, autoCommit: false } });
await consumer.connect();
await consumer.subscribe({ topic });
let handled = 0;
await consumer.run({
  eachMessage: async ({ partition, message }) => {
    if (++handled === 20) await consumer.commitOffsets([{ topic, partition, offset: String(Number(message.offset) + 1) }]);
  },
});
await until(() => handled >= 20);
await consumer.disconnect();

const admin = kafka.admin();
await admin.connect();
const newest = Number((await admin.fetchTopicOffsets(topic))[0]!.high);
const bookmark = Number((await admin.fetchOffsets({ groupId, topics: [topic] }))[0]!.partitions[0]!.offset);
console.log({ newest, bookmark, lag: newest - bookmark });
await admin.disconnect();
await producer.disconnect();
