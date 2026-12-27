import { KafkaJS } from "@confluentinc/kafka-javascript";

export const kafka = new KafkaJS.Kafka({
  kafkaJS: { brokers: [process.env.KAFKA_BROKERS ?? "localhost:9092"], logLevel: KafkaJS.logLevel.ERROR },
});

/** A new, empty topic for every run, so that old messages never disturb a lesson. */
export async function freshTopic(name: string, partitions: number): Promise<string> {
  const topic = `${name}-${Date.now()}`;
  const admin = kafka.admin();
  await admin.connect();
  await admin.createTopics({ topics: [{ topic, numPartitions: partitions }] }).catch(() => {}); // or auto-created
  await admin.disconnect();
  return topic;
}

/** Wait until something is true, and do not wait forever. */
export async function until(condition: () => boolean, ms = 30_000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error("timed out waiting");
    await new Promise((r) => setTimeout(r, 25));
  }
}
