import { createHash } from "node:crypto";
import { config } from "../../config.ts";
import { pool, withTransaction } from "../../db/pool.ts";
import { invalidate } from "../../lib/cache.ts";
import { AppError, conflict, notFound } from "../../lib/errors.ts";
import { bookingsTotal } from "../../lib/metrics.ts";
import { recordEvent } from "../../lib/outbox.ts";
import { charge } from "../../lib/payments.ts";
import { eventCacheKey } from "../events/service.ts";

export type Booking = {
  id: string; eventId: string; quantity: number; totalCents: number;
  status: "held" | "paying" | "confirmed" | "expired"; expiresAt: Date;
};
const columns = `id, event_id AS "eventId", quantity, total_cents AS "totalCents", status, expires_at AS "expiresAt"`;

export type CreateBooking = { userId: string; eventId: string; quantity: number; idempotencyKey: string };

/**
 * Reserve tickets for a few minutes. Everything happens in one transaction:
 * claim the idempotency key, take the stock, create the booking, record the event.
 */
export async function createBooking(input: CreateBooking): Promise<{ booking: Booking; replayed: boolean }> {
  const requestHash = createHash("sha256").update(`${input.eventId}:${input.quantity}`).digest("hex");

  const result = await withTransaction(async (tx) => {
    // A second request with the same key waits here until the first one commits or rolls back.
    const claim = await tx.query(
      `INSERT INTO idempotency_keys (user_id, key, request_hash) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [input.userId, input.idempotencyKey, requestHash]);
    if (claim.rowCount === 0) {
      const { rows } = await tx.query<{ request_hash: string; response: Booking }>(
        "SELECT request_hash, response FROM idempotency_keys WHERE user_id = $1 AND key = $2",
        [input.userId, input.idempotencyKey]);
      if (rows[0]!.request_hash !== requestHash) {
        throw new AppError(422, "idempotency_key_reused", "This Idempotency-Key was used for a different request");
      }
      return { booking: rows[0]!.response, replayed: true };
    }

    // Check and decrement in ONE statement. Reading first and writing later would oversell.
    const stock = await tx.query<{ price_cents: number }>(
      `UPDATE events SET available = available - $2
       WHERE id = $1 AND available >= $2 AND starts_at > now() RETURNING price_cents`,
      [input.eventId, input.quantity]);
    const event = stock.rows[0];
    if (!event) {
      const exists = await tx.query("SELECT 1 FROM events WHERE id = $1", [input.eventId]);
      throw exists.rowCount ? conflict("sold_out", "Not enough tickets left") : notFound("Event");
    }

    const { rows } = await tx.query<Booking>(
      `INSERT INTO bookings (user_id, event_id, quantity, total_cents, expires_at)
       VALUES ($1, $2, $3, $4, now() + $5 * interval '1 second') RETURNING ${columns}`,
      [input.userId, input.eventId, input.quantity, event.price_cents * input.quantity, config.HOLD_SECONDS]);
    const booking = rows[0]!;
    await recordEvent(tx, {
      type: "booking.held", bookingId: booking.id, eventId: booking.eventId,
      expiresAt: booking.expiresAt.toISOString(),
    });
    await tx.query("UPDATE idempotency_keys SET response = $3 WHERE user_id = $1 AND key = $2",
      [input.userId, input.idempotencyKey, booking]);
    return { booking, replayed: false };
  }).catch((err: unknown) => {
    bookingsTotal.inc({ outcome: err instanceof AppError ? err.code : "error" });
    throw err;
  });

  bookingsTotal.inc({ outcome: result.replayed ? "replayed" : "held" });
  if (!result.replayed) await invalidate(eventCacheKey(input.eventId)); // after COMMIT, never before
  return result;
}

/**
 * held -> paying -> confirmed. The state change is the lock: only one request can move a booking
 * from held to paying, and no database transaction stays open while we wait for the provider.
 */
export async function payBooking(userId: string, bookingId: string, card: string): Promise<Booking> {
  const { rows } = await pool.query<Booking>(
    `UPDATE bookings SET status = 'paying', updated_at = now()
     WHERE id = $1 AND user_id = $2 AND status = 'held' AND expires_at > now() RETURNING ${columns}`,
    [bookingId, userId]);
  const booking = rows[0];
  if (!booking) {
    const current = await getBooking(userId, bookingId); // throws 404 if it is not theirs
    if (current.status === "confirmed") return current; // paying twice is harmless
    if (current.status === "paying") throw conflict("payment_in_progress", "A payment is already running");
    throw conflict("hold_expired", "Your hold has expired, book again");
  }

  const backToHeld = () =>
    pool.query("UPDATE bookings SET status = 'held', updated_at = now() WHERE id = $1 AND status = 'paying'", [bookingId]);
  // The booking id is the provider's idempotency key, so retrying after a timeout cannot charge twice.
  const payment = await charge({ idempotencyKey: `booking-${bookingId}`, amountCents: booking.totalCents, card })
    .catch(async (err: unknown) => { await backToHeld(); throw err; });
  if (payment.status === "declined") {
    await backToHeld();
    throw new AppError(402, "card_declined", "The card was declined");
  }

  return withTransaction(async (tx) => {
    const done = await tx.query<Booking & { email: string }>(
      `UPDATE bookings SET status = 'confirmed', payment_ref = $2, updated_at = now()
       WHERE id = $1 RETURNING ${columns}`, [bookingId, payment.ref]);
    const user = await tx.query<{ email: string }>("SELECT email FROM users WHERE id = $1", [userId]);
    await recordEvent(tx, {
      type: "booking.confirmed", bookingId, eventId: booking.eventId, email: user.rows[0]!.email,
    });
    return done.rows[0]!;
  });
}

export async function getBooking(userId: string, bookingId: string): Promise<Booking> {
  // user_id in the WHERE clause: someone else's booking looks exactly like a missing one.
  const { rows } = await pool.query<Booking>(
    `SELECT ${columns} FROM bookings WHERE id = $1 AND user_id = $2`, [bookingId, userId]);
  if (!rows[0]) throw notFound("Booking");
  return rows[0];
}

/** Give the tickets back. Running it twice, or after payment, does nothing. */
export async function expireBooking(bookingId: string): Promise<boolean> {
  return withTransaction(async (tx) => {
    const { rows } = await tx.query<{ event_id: string; quantity: number }>(
      `UPDATE bookings SET status = 'expired', updated_at = now()
       WHERE id = $1 AND status = 'held' AND expires_at <= now() RETURNING event_id, quantity`, [bookingId]);
    const booking = rows[0];
    if (!booking) return false;
    await tx.query("UPDATE events SET available = available + $2 WHERE id = $1", [booking.event_id, booking.quantity]);
    await recordEvent(tx, { type: "booking.expired", bookingId, eventId: booking.event_id });
    return true;
  });
}

/** Safety net: catches holds whose delayed job was lost and payments cut off by a crash. */
export async function sweepBookings(): Promise<number> {
  await pool.query(`UPDATE bookings SET status = 'held', updated_at = now()
                    WHERE status = 'paying' AND updated_at < now() - interval '2 minutes'`);
  const { rows } = await pool.query<{ id: string }>(
    "SELECT id FROM bookings WHERE status = 'held' AND expires_at <= now() ORDER BY expires_at LIMIT 500");
  let expired = 0;
  for (const row of rows) if (await expireBooking(row.id)) expired++;
  return expired;
}
