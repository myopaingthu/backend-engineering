import { pool } from "../../db/pool.ts";

export type EventRow = {
  id: string; name: string; venue: string; startsAt: Date;
  priceCents: number; capacity: number; available: number;
};
const columns = `id, name, venue, starts_at AS "startsAt", price_cents AS "priceCents", capacity, available`;

export type Cursor = { startsAt: string; id: string };

/** Keyset pagination: "rows after this one", so page 1000 costs the same as page 1. */
export async function listEvents(limit: number, after?: Cursor): Promise<EventRow[]> {
  const { rows } = after
    ? await pool.query<EventRow>(
        `SELECT ${columns} FROM events WHERE (starts_at, id) > ($1, $2) ORDER BY starts_at, id LIMIT $3`,
        [after.startsAt, after.id, limit])
    : await pool.query<EventRow>(
        `SELECT ${columns} FROM events WHERE starts_at > now() ORDER BY starts_at, id LIMIT $1`, [limit]);
  return rows;
}

export async function findEvent(id: string): Promise<EventRow | null> {
  const { rows } = await pool.query<EventRow>(`SELECT ${columns} FROM events WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export type NewEvent = { name: string; venue: string; startsAt: Date; priceCents: number; capacity: number };

export async function insertEvent(organizerId: string, e: NewEvent): Promise<EventRow> {
  const { rows } = await pool.query<EventRow>(
    `INSERT INTO events (organizer_id, name, venue, starts_at, price_cents, capacity, available)
     VALUES ($1, $2, $3, $4, $5, $6, $6) RETURNING ${columns}`,
    [organizerId, e.name, e.venue, e.startsAt, e.priceCents, e.capacity]);
  return rows[0]!;
}
