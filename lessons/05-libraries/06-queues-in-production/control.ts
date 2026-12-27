import { Queue, Worker, QueueEvents } from "bullmq";
import { Redis } from "ioredis";
const connection = new Redis(process.env.REDIS_URL!, { maxRetriesPerRequest: null });
const queue = new Queue<{ n: string }>("lesson-control", { connection });
await queue.obliterate({ force: true });

// Add first, then start the worker, so that the order is visible
await queue.add("job", { n: "normal" }, { priority: 10 });
await queue.add("job", { n: "urgent" }, { priority: 1 }); // a smaller number goes first
await queue.add("job", { n: "later" }, { delay: 300 });

const order: string[] = [];
const events = new QueueEvents("lesson-control", { connection });
await events.waitUntilReady();
const worker = new Worker<{ n: string }>("lesson-control", async (job) => { order.push(job.data.n); }, {
  connection,
  limiter: { max: 100, duration: 1000 }, // never more than 100 jobs per second, over ALL workers
});
while (order.length < 3) await new Promise((r) => setTimeout(r, 20));
console.log(order);
await worker.close(); await events.close(); await queue.close(); connection.disconnect();
