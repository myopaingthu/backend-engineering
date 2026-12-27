import { describe, expect, it } from "vitest";
import { cached } from "../src/lib/cache.ts";
import { api, createEvent, createUser, useCleanState } from "./helpers.ts";

useCleanState();

describe("auth", () => {
  const user = { email: "ada@test.dev", password: "correct horse" };
  const login = async () => (await api.post("/v1/auth/login").send(user).expect(200)).body;

  it("registers, logs in, and rejects a wrong password", async () => {
    await api.post("/v1/auth/register").send(user).expect(201);
    await api.post("/v1/auth/register").send(user).expect(409);
    expect((await login()).accessToken).toBeTypeOf("string");
    await api.post("/v1/auth/login").send({ ...user, password: "wrong password" }).expect(401);
  });

  it("rotates refresh tokens and revokes the family when one is reused", async () => {
    await api.post("/v1/auth/register").send(user);
    const first = await login();
    const second = (await api.post("/v1/auth/refresh").send({ refreshToken: first.refreshToken }).expect(200)).body;
    await api.post("/v1/auth/refresh").send({ refreshToken: first.refreshToken }).expect(401); // stolen copy
    await api.post("/v1/auth/refresh").send({ refreshToken: second.refreshToken }).expect(401); // family is dead
  });

  it("limits login attempts per account, whatever the password", async () => {
    await api.post("/v1/auth/register").send(user); // counts as one attempt
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await api.post("/v1/auth/login").send({ ...user, password: "guess number " + i });
      statuses.push(res.status);
    }
    expect(statuses).toEqual([401, 401, 401, 401, 429, 429]);
  });

  it("rejects a tampered token", async () => {
    const { auth } = await createUser();
    await api.get("/v1/events").set("authorization", auth.slice(0, -3) + "abc").expect(401);
  });
});

describe("events", () => {
  const event = { name: "New show", venue: "Hall 2", startsAt: "2099-01-01T20:00:00Z", priceCents: 1000, capacity: 50 };

  it("lets only organizers create events", async () => {
    const [customer, organizer] = [await createUser(), await createUser("organizer")];
    await api.post("/v1/events").send(event).expect(401);
    await api.post("/v1/events").set("authorization", customer.auth).send(event).expect(403);
    const res = await api.post("/v1/events").set("authorization", organizer.auth).send(event).expect(201);
    expect(res.headers["location"]).toBe(`/v1/events/${res.body.id}`);
  });

  it("pages through every event exactly once", async () => {
    for (let i = 0; i < 7; i++) await createEvent(10, `Show ${i}`);
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const res: { body: { items: { name: string }[]; nextCursor: string | null } } = await api.get("/v1/events").query({ limit: 3, ...(cursor ? { cursor } : {}) }).expect(200);
      seen.push(...res.body.items.map((e) => e.name));
      cursor = res.body.nextCursor;
    } while (cursor);
    expect(seen).toHaveLength(7);
    expect(new Set(seen).size).toBe(7);
  });

  it("answers 404 and 400 with problem+json", async () => {
    expect((await api.get("/v1/events/999").expect(404)).body).toMatchObject({ status: 404, code: "not_found" });
    expect((await api.get("/v1/events/abc").expect(400)).body.errors[0].path).toBe("id");
    await api.get("/v1/events?cursor=garbage").expect(400);
    await api.post("/v1/auth/login").set("content-type", "application/json").send("{oops").expect(400);
  });
});

describe("cache", () => {
  it("runs the loader once for 100 simultaneous misses", async () => {
    let calls = 0;
    const load = async () => { calls++; await new Promise((r) => setTimeout(r, 20)); return { n: 1 }; };
    const results = await Promise.all(Array.from({ length: 100 }, () => cached("hot", 60, load)));
    expect(calls).toBe(1);
    expect(results.every((r) => r.n === 1)).toBe(true);
  });
});

it("reports health and metrics", async () => {
  await api.get("/healthz").expect(200);
  expect((await api.get("/readyz").expect(200)).body).toEqual({ database: true, cache: true, shuttingDown: false });
  expect((await api.get("/metrics").expect(200)).text).toContain("http_request_duration_seconds");
});
