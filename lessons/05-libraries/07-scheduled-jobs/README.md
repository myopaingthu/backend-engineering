---
title: "Scheduled jobs"
summary: "Cron expressions, and why your nightly report ran three times."
minutes: 20
asked: sometimes
needs: redis
---

# 5.7 Scheduled jobs

Some work starts with the clock and not with a user: nightly reports, cleaning up, reminders.

## Reading a cron expression

```text
┌ minute (0-59)
│ ┌ hour (0-23)
│ │ ┌ day of month (1-31)
│ │ │ ┌ month (1-12)
│ │ │ │ ┌ day of week (0-6, Sunday = 0)
0 9 * * 1        every Monday at 09:00
*/15 * * * *     every 15 minutes
0 2 1 * *        on the first of each month at 02:00
```

```ts file=cron.ts
import { Cron } from "croner";

const next = (pattern: string, timezone: string) =>
  new Cron(pattern, { timezone, paused: true }).nextRun(new Date("2027-01-01T00:00:00Z"))?.toISOString();

// Always say which time zone. 9 o'clock where?
console.log("Bangkok:", next("0 9 * * 1", "Asia/Bangkok"));
console.log("UTC:    ", next("0 9 * * 1", "UTC"));
```
```text output="node cron.ts"
Bangkok: 2027-01-04T02:00:00.000Z
UTC:     2027-01-04T09:00:00.000Z
```

Containers normally run in UTC. Without an explicit time zone, your 9:00 report arrives at 16:00 in Bangkok. In countries with daylight saving time, 02:30 does not exist on one day of the year and happens twice on another. So schedule important jobs outside 1 to 3 a.m., or use UTC.

## The problem: three servers, three reports

`node-cron` and `croner` run **inside your process**. That is fine for one process. When you scale to three instances, each has its own timer: the report goes out three times. And if the process is restarting at 02:00, it does not go out at all.

Solutions:

| Solution | How |
| --- | --- |
| **BullMQ job scheduler** | the schedule lives in Redis, each run becomes one job, any worker may take it |
| **Kubernetes CronJob**, cloud scheduler | the platform starts a container or calls a URL |
| **A database lock** | everyone wakes up, only the one with the lock works |

```ts file=scheduler.ts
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
```
```text output="node scheduler.ts"
schedulers: 1
two workers, but each beat ran once: 3
```

`upsert` means "create or update". You can call it at every start, and a changed time is simply updated.

## Make scheduled jobs robust

1. **Safe to run twice.** A report for 2027-01-05 should have a unique key with that date.
2. **Catches up.** Do not process "the last 24 hours". Process "everything since the last successful run". Then a missed night repairs itself.
3. **No overlap.** If a run takes longer than the interval, the next one must wait or skip.
4. **Report silence.** A job that does not run throws no error. Use a "dead man's switch": the job pings a monitor (such as Healthchecks.io), which alerts you when the ping is *missing*.

## In TicketRush
Each hold has its own delayed job. As a safety net, a [scheduler](../../../app/src/worker.ts) sweeps expired holds every minute. If a job is ever lost, the tickets still come back.

## Interview questions

### What happens with node-cron when you scale to several instances?
Each instance runs the job. I move the schedule to a shared place: a BullMQ job scheduler, a Kubernetes CronJob, or a lock in the database.

### How do you make a nightly job reliable?
It processes everything since the last successful run, is idempotent per period, cannot overlap with itself, retries, and a monitor alerts when it did not finish by a certain time.

### Delayed job or periodic sweep?
A delayed job per item is exact in time but can be lost. A sweep is robust but coarse. For important things, I use both: the job for speed, the sweep for safety.

### What about time zones?
Store in UTC, schedule with an explicit time zone if the business thinks in local time, and be careful with daylight saving changes.

## Exercises

### Per-tenant schedules
500 customers each choose the time of their daily report. How do you do it?
<details>
<summary>Show the answer</summary>

One job scheduler per customer: `upsertJobScheduler("report-" + tenantId, { pattern, tz })`, updated when settings change and removed when the customer leaves. Or one sweep per minute that selects customers whose `next_run_at` is due, with `FOR UPDATE SKIP LOCKED`. The second is easier to inspect and repair, because the state lives in your database.

</details>

## One-liners
- **Scale**: "In-process cron runs once per instance; put the schedule in Redis or the platform."
- **Robust**: "Process everything since the last success, not the last 24 hours."
- **Silence**: "Alert on the missing success, not only on errors."

## Read more
- [BullMQ: Job schedulers](https://docs.bullmq.io/guide/job-schedulers)
