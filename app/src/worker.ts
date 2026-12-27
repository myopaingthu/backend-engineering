import { setTimeout as sleep } from "node:timers/promises";
import { Worker, type Processor } from "bullmq";
import { createTransport } from "nodemailer";
import { config } from "./config.ts";
import { pool } from "./db/pool.ts";
import { invalidate } from "./lib/cache.ts";
import { logger } from "./lib/logger.ts";
import { relayOutbox, type DomainEvent } from "./lib/outbox.ts";
import { queueConnection, redis } from "./lib/redis.ts";
import { onShutdown } from "./lib/shutdown.ts";
import { expireBooking, sweepBookings } from "./modules/bookings/service.ts";
import { findEvent } from "./modules/events/repository.ts";
import { eventCacheKey } from "./modules/events/service.ts";
import { allQueues, emails, holds, type EmailJob, type HoldJob } from "./queues.ts";
import { AVAILABILITY_CHANNEL } from "./realtime.ts";

const workers: Worker[] = [];
/** Consumers can receive the same job twice, so every handler must be safe to repeat. */
export function startWorkers(): void {
  const start = <T>(name: string, handler: Processor<T>, concurrency: number) => {
    const worker = new Worker<T>(name, handler, { connection: queueConnection, concurrency });
    worker.on("failed", (job, err) => logger.error({ queue: name, job: job?.id, attempt: job?.attemptsMade, err: err.message }, "job failed"));
    worker.on("error", (err) => logger.error({ queue: name, err: err.message }, "worker error"));
    workers.push(worker as Worker);
  };

  start<DomainEvent>("domain-events", async ({ data }) => {
    switch (data.type) {
      case "booking.held":
        await holds.add("expire", { bookingId: data.bookingId }, {
          jobId: `expire-${data.bookingId}`, // same id = same job, so a repeat adds nothing
          delay: Math.max(0, Date.parse(data.expiresAt) - Date.now()) + 50,
        });
        break;
      case "booking.confirmed":
        await emails.add("ticket", {
          to: data.email, subject: "Your tickets", text: `Booking ${data.bookingId} is confirmed.`,
        }, { jobId: `ticket-${data.bookingId}` });
        break;
      case "booking.expired":
        break;
      default:
        data satisfies never; // compile error if a new event type is not handled
    }
    await publishAvailability(data.eventId);
  }, 10);

  start<HoldJob>("holds", async (job) => {
    if (job.name === "sweep") return { expired: await sweepBookings() };
    return { expired: await expireBooking(job.data.bookingId) };
  }, 10);

  const mailer = config.SMTP_URL ? createTransport(config.SMTP_URL) : createTransport({ jsonTransport: true });
  start<EmailJob>("emails", async ({ data }) => {
    await mailer.sendMail({ from: "tickets@ticketrush.example", ...data });
    logger.info({ subject: data.subject }, "email sent");
  }, 5);
}

async function publishAvailability(eventId: string): Promise<void> {
  await invalidate(eventCacheKey(eventId));
  const event = await findEvent(eventId);
  if (event) await redis.publish(AVAILABILITY_CHANNEL, JSON.stringify({ eventId, available: event.available }));
}

export async function stopWorkers(): Promise<void> {
  await Promise.all(workers.map((w) => w.close())); // waits for running jobs to finish
}

if (process.argv[1] === import.meta.filename) {
  startWorkers();
  // One scheduler no matter how many workers run: BullMQ stores it in Redis under this id.
  await holds.upsertJobScheduler("sweep", { every: 60_000 }, { name: "sweep", data: { bookingId: "" } });

  let running = true;
  const relay = (async () => {
    while (running) {
      const moved = await relayOutbox().catch((err: unknown) => { logger.error({ err }, "outbox relay failed"); return 0; });
      if (moved === 0) await sleep(250);
    }
  })();
  logger.info("TicketRush worker is running");

  onShutdown([
    ["relay", () => { running = false; return relay; }],
    ["workers", stopWorkers],
    ["queues", () => Promise.all(allQueues.map((q) => q.close()))],
    ["postgres", () => pool.end()],
    ["redis", () => Promise.all([redis.quit(), queueConnection.quit()])],
  ]);
}
