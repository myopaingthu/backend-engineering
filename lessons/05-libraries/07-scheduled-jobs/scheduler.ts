import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
const connection = new Redis(process.env.REDIS_URL!, { maxRetriesPerRequest: null });
const queue = new Queue("lesson-schedule", { connection });
await queue.obliterate({ force: true });

// Three "servers" start and all register the same scheduler. The id makes it one
for (let server = 1; server <= 3; server++) {
  await queue.upsertJobScheduler("nightly-report", { pattern: "0 2 * * *", tz: "Asia/Bangkok" }, { name: "report" });
}
console.log("schedulers:", (await queue.getJobSchedulers()).length);

// A fast one, to see it work, with two workers competing
await queue.upsertJobScheduler("heartbeat", { every: 100, limit: 3 }, { name: "beat" });
let runs = 0;
const workers = [1, 2].map(() => new Worker("lesson-schedule", async () => { runs++; }, { connection }));
await new Promise((r) => setTimeout(r, 700));
console.log("two workers, but each beat ran once:", runs);

await Promise.all(workers.map((w) => w.close()));
await queue.removeJobScheduler("nightly-report");
await queue.close(); connection.disconnect();
