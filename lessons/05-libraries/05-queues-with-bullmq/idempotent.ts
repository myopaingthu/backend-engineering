import { Queue, Worker, QueueEvents } from "bullmq";
import { Redis } from "ioredis";
const connection = new Redis(process.env.REDIS_URL!, { maxRetriesPerRequest: null });
const queue = new Queue<{ bookingId: string }>("lesson-tickets", { connection });
await queue.obliterate({ force: true });
await connection.del("sent:b1");

let emails = 0;
const worker = new Worker<{ bookingId: string }>("lesson-tickets", async (job) => {
  // Protection in the handler: only the first one gets the key
  const first = await connection.set(`sent:${job.data.bookingId}`, "1", "EX", 86_400, "NX");
  if (!first) return "already sent";
  emails++;
  return "sent";
}, { connection });
const events = new QueueEvents("lesson-tickets", { connection: connection.duplicate() });
await events.waitUntilReady();

const first = await queue.add("ticket", { bookingId: "b1" });
const duplicate = await queue.add("ticket", { bookingId: "b1" }); // the same work arrives again
console.log(await first.waitUntilFinished(events), "/", await duplicate.waitUntilFinished(events), "| emails:", emails);

// Protection at the door: a second job with the same jobId is not added
await queue.pause();
await queue.add("ticket", { bookingId: "b2" }, { jobId: "ticket-b2" });
await queue.add("ticket", { bookingId: "b2" }, { jobId: "ticket-b2" });
console.log("waiting jobs:", await queue.getWaitingCount());

await worker.close(); await events.close(); await queue.close(); connection.disconnect();
