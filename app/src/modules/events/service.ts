import { cached } from "../../lib/cache.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import * as repo from "./repository.ts";

export const eventCacheKey = (id: string) => `event:${id}`;

export async function getEvent(id: string) {
  // Availability may be up to 5 seconds old here. That is fine for reading:
  // the booking transaction checks the real number in PostgreSQL.
  const event = await cached(eventCacheKey(id), 5, () => repo.findEvent(id));
  if (!event) throw notFound("Event");
  return event;
}

export async function listEvents(limit: number, cursor?: string) {
  const after = cursor ? decodeCursor(cursor) : undefined;
  return cached(`events:${limit}:${cursor ?? "first"}`, 10, async () => {
    const rows = await repo.listEvents(limit + 1, after); // one extra row tells us if there is more
    const items = rows.slice(0, limit);
    const last = items.at(-1);
    return { items, nextCursor: rows.length > limit && last ? encodeCursor(last) : null };
  });
}

const encodeCursor = (e: repo.EventRow) =>
  Buffer.from(JSON.stringify([e.startsAt.toISOString(), e.id])).toString("base64url");

function decodeCursor(cursor: string): repo.Cursor {
  try {
    const [startsAt, id] = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (Number.isNaN(Date.parse(startsAt)) || !/^\d+$/.test(id)) throw new Error("bad cursor");
    return { startsAt, id };
  } catch {
    throw new AppError(400, "bad_cursor", "The cursor is not valid");
  }
}
