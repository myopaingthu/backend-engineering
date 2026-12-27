import { Queue, QueueEvents, Worker } from "bullmq";
import { Redis } from "ioredis";

// Workers wait on Redis for a long time, so BullMQ requires maxRetriesPerRequest: null
const connection = new Redis(process.env.REDIS_URL!, { maxRetriesPerRequest: null });
type EmailJob = { to: string };

const queue = new Queue<EmailJob>("lesson-emails", { connection });
await queue.obliterate({ force: true });

const worker = new Worker<EmailJob>("lesson-emails", async (job) => {
  console.log(`  worker: sending to ${job.data.to} (attempt ${job.attemptsMade + 1})`);
  if (job.data.to === "bob@x.dev" && job.attemptsMade < 2) throw new Error("mail server busy");
  return "delivered";
}, { connection, concurrency: 5 }); // up to 5 jobs at the same time

const events = new QueueEvents("lesson-emails", { connection: connection.duplicate() });
await events.waitUntilReady();

const ada = await queue.add("welcome", { to: "ada@x.dev" });
console.log("ada:", await ada.waitUntilFinished(events));

const bob = await queue.add("welcome", { to: "bob@x.dev" }, {
  attempts: 3, // try up to three times
  backoff: { type: "exponential", delay: 20 }, // wait 20 ms, then 40 ms
});
console.log("bob:", await bob.waitUntilFinished(events));

await worker.close(); // finishes running jobs first
await events.close(); await queue.close(); connection.disconnect();
