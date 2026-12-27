import { freshTopic, kafka, until } from "../02-kafka-hands-on/kafka.ts";

const topic = await freshTopic("payments", 1);
const groupId = `billing-${topic}`;
const producer = kafka.producer();
await producer.connect();
await producer.send({ topic, messages: ["invoice 1", "invoice 2", "invoice 3"].map((value) => ({ value })) });

/** Reads until `stopAfter` messages are handled. `crashBeforeCommit` never confirms the last one. */
async function run(name: string, stopAfter: number, crashBeforeCommit: boolean) {
  const consumer = kafka.consumer({ kafkaJS: { groupId, fromBeginning: true, autoCommit: false } });
  await consumer.connect();
  await consumer.subscribe({ topic });
  let handled = 0;
  await consumer.run({
    eachMessage: async ({ partition, message }) => {
      if (handled === stopAfter) return;
      console.log(`${name}: sends ${message.value}`); // the work
      handled++;
      if (crashBeforeCommit && handled === stopAfter) return; // power failure right here
      await consumer.commitOffsets([{ topic, partition, offset: String(Number(message.offset) + 1) }]); // "next, please"
    },
  });
  await until(() => handled === stopAfter);
  await consumer.disconnect();
}
await run("worker 1", 2, true);
console.log("--- worker 1 is gone, worker 2 takes over");
await run("worker 2", 2, false);
await producer.disconnect();
