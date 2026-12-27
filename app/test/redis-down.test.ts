import { afterAll, expect, it } from "vitest";

// Each test file loads its own copy of the app. This one points at a port where nothing listens.
process.env.REDIS_URL = "redis://localhost:1";
const { api, createEvent, createUser, book, available } = await import("./helpers.ts");
const { pool } = await import("../src/db/pool.ts");
const { queueConnection, redis } = await import("../src/lib/redis.ts");
const { allQueues } = await import("../src/queues.ts");

afterAll(async () => {
  redis.disconnect();
  queueConnection.disconnect();
  await Promise.allSettled(allQueues.map((q) => q.disconnect()));
  await pool.end();
});

it("keeps serving and booking without Redis, quickly", async () => {
  const eventId = await createEvent(5);
  const user = await createUser();
  const start = Date.now();

  await api.get(`/v1/events/${eventId}`).expect(200); // no cache: straight from the database
  await book(user.auth, eventId, "no-redis-key").expect(201); // rate limit counted in memory
  expect((await api.get("/readyz").expect(200)).body).toMatchObject({ database: true, cache: false });

  expect(await available(eventId)).toBe(4);
  expect(Date.now() - start).toBeLessThan(2_000); // it must not hang waiting for a reconnect
});
