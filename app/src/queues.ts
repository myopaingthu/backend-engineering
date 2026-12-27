import { Queue, type JobsOptions } from "bullmq";
import type { DomainEvent } from "./lib/outbox.ts";
import { logger } from "./lib/logger.ts";
import { queueConnection } from "./lib/redis.ts";

const defaults: JobsOptions = {
  attempts: 5,
  backoff: { type: "exponential", delay: 1_000, jitter: 0.5 },
  removeOnComplete: { age: 24 * 3600, count: 10_000 }, // keep Redis from growing forever
  removeOnFail: false, // failed jobs are our dead-letter queue: keep them to inspect and retry
};

export type EmailJob = { to: string; subject: string; text: string };
export type HoldJob = { bookingId: string };

const options = { connection: queueConnection, defaultJobOptions: defaults };
export const domainEvents = new Queue<DomainEvent>("domain-events", options);
export const holds = new Queue<HoldJob>("holds", options);
export const emails = new Queue<EmailJob>("emails", options);
export const allQueues = [domainEvents, holds, emails];
for (const queue of allQueues) queue.on("error", (err) => logger.warn({ queue: queue.name, err: err.message }, "queue error"));
