import { randomUUID } from "node:crypto";
import { once } from "node:events";
import supertest from "supertest";
import { afterAll, beforeEach } from "vitest";
import { createApp } from "../src/app.ts";
import { pool } from "../src/db/pool.ts";
import { queueConnection, redis } from "../src/lib/redis.ts";
import { signAccessToken, type Role } from "../src/modules/auth/tokens.ts";
import { allQueues } from "../src/queues.ts";

export const api = supertest(createApp());

/** Call at the top of a test file: every test starts from an empty world.
 * Ids keep counting up on purpose: a reused booking id would look like a repeated payment. */
export function useCleanState(): void {
  beforeEach(async () => {
    await pool.query("TRUNCATE users, refresh_tokens, events, bookings, idempotency_keys, outbox CASCADE");
    if (redis.status !== "ready") await once(redis, "ready");
    await redis.flushdb();
  });
  afterAll(async () => {
    await Promise.all(allQueues.map((q) => q.close()));
    await pool.end();
    redis.disconnect();
    queueConnection.disconnect();
  });
}

/** Insert a user directly: hashing passwords in every test would make the suite slow. */
export async function createUser(role: Role = "customer") {
  const { rows } = await pool.query<{ id: string }>(
    "INSERT INTO users (email, password_hash, role) VALUES ($1, 'x', $2) RETURNING id", [`${randomUUID()}@test.dev`, role]);
  const id = rows[0]!.id;
  return { id, auth: `Bearer ${await signAccessToken({ id, role })}` };
}

export async function createEvent(capacity: number, name = "Test concert"): Promise<string> {
  const organizer = await createUser("organizer");
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO events (organizer_id, name, venue, starts_at, price_cents, capacity, available)
     VALUES ($1, $2, 'Hall 1', now() + interval '1 day', 5000, $3, $3) RETURNING id`, [organizer.id, name, capacity]);
  return rows[0]!.id;
}

export const book = (auth: string, eventId: string, key: string, quantity = 1) =>
  api.post("/v1/bookings").set("authorization", auth).set("idempotency-key", key).send({ eventId, quantity });

export const available = async (eventId: string) =>
  (await pool.query<{ available: number }>("SELECT available FROM events WHERE id = $1", [eventId])).rows[0]!.available;
