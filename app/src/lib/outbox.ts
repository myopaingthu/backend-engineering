import type pg from "pg";
import { withTransaction } from "../db/pool.ts";
import { domainEvents } from "../queues.ts";

export type DomainEvent =
  | { type: "booking.held"; bookingId: string; eventId: string; expiresAt: string }
  | { type: "booking.confirmed"; bookingId: string; eventId: string; email: string }
  | { type: "booking.expired"; bookingId: string; eventId: string };

/** Call inside the transaction that changes the data: both are saved, or neither is. */
export async function recordEvent(tx: pg.PoolClient, event: DomainEvent): Promise<void> {
  await tx.query("INSERT INTO outbox (type, payload) VALUES ($1, $2)", [event.type, event]);
}

/** Move unpublished events to the queue. Safe to run in many workers at once (SKIP LOCKED). */
export async function relayOutbox(batchSize = 100): Promise<number> {
  return withTransaction(async (tx) => {
    const { rows } = await tx.query<{ id: string; type: string; payload: DomainEvent }>(
      `SELECT id, type, payload FROM outbox WHERE published_at IS NULL
       ORDER BY id LIMIT $1 FOR UPDATE SKIP LOCKED`, [batchSize]);
    if (rows.length === 0) return 0;
    // If we crash after addBulk and before COMMIT, the events are sent again next time.
    // jobId makes BullMQ ignore the copies while the first job is still in Redis.
    await domainEvents.addBulk(rows.map((r) => ({ name: r.type, data: r.payload, opts: { jobId: `outbox-${r.id}` } })));
    await tx.query("UPDATE outbox SET published_at = now() WHERE id = ANY($1)", [rows.map((r) => r.id)]);
    return rows.length;
  });
}
