import { FlowProducer, Queue, QueueEvents, Worker } from "bullmq";
import { Redis } from "ioredis";
const connection = new Redis(process.env.REDIS_URL!, { maxRetriesPerRequest: null });
const queue = new Queue("lesson-flow", { connection });
await queue.obliterate({ force: true });

const worker = new Worker("lesson-flow", async (job) => {
  if (job.name === "count") return job.data.city.length * 100;
  const parts = Object.values(await job.getChildrenValues<number>());
  return parts.reduce((a, b) => a + b, 0);
}, { connection, concurrency: 3 });
const events = new QueueEvents("lesson-flow", { connection });
await events.waitUntilReady();

const flow = new FlowProducer({ connection });
const { job } = await flow.add({
  name: "merge", queueName: "lesson-flow",
  children: ["Bangkok", "Yangon", "Tokyo"].map((city) => ({ name: "count", queueName: "lesson-flow", data: { city } })),
});
console.log("total:", await job.waitUntilFinished(events));
await worker.close(); await events.close(); await flow.close(); await queue.close(); connection.disconnect();
