import { describe, expect, it } from "vitest";
import { pool } from "../src/db/pool.ts";
import { expireBooking, sweepBookings } from "../src/modules/bookings/service.ts";
import { api, available, book, createEvent, createUser, useCleanState } from "./helpers.ts";

useCleanState();

describe("creating a booking", () => {
  it("never oversells: 60 buyers race for 10 tickets, exactly 10 win", async () => {
    const eventId = await createEvent(10);
    const buyers = await Promise.all(Array.from({ length: 60 }, () => createUser()));

    const responses = await Promise.all(buyers.map((b, i) => book(b.auth, eventId, `race-key-${i}`)));

    expect(responses.filter((r) => r.status === 201)).toHaveLength(10);
    expect(responses.filter((r) => r.status === 409 && r.body.code === "sold_out")).toHaveLength(50);
    expect(await available(eventId)).toBe(0);
  });

  it("is idempotent: a double click with the same key makes one booking", async () => {
    const eventId = await createEvent(10);
    const user = await createUser();

    const [a, b] = await Promise.all([
      book(user.auth, eventId, "same-key-1", 2),
      book(user.auth, eventId, "same-key-1", 2),
    ]);

    expect([a.status, b.status]).toEqual([201, 201]);
    expect(a.body).toEqual(b.body);
    expect(await available(eventId)).toBe(8);
  });

  it("rejects a key reused for a different request", async () => {
    const eventId = await createEvent(10);
    const user = await createUser();
    await book(user.auth, eventId, "same-key-2", 1).expect(201);
    const res = await book(user.auth, eventId, "same-key-2", 3).expect(422);
    expect(res.body.code).toBe("idempotency_key_reused");
  });

  it("lets the same key succeed later if the first try failed", async () => {
    const eventId = await createEvent(1);
    const [first, second] = [await createUser(), await createUser()];
    const held = await book(first.auth, eventId, "first-key-1").expect(201);
    await book(second.auth, eventId, "retry-key-1").expect(409);
    await pool.query("UPDATE bookings SET expires_at = now() - interval '1 second'");
    await expireBooking(held.body.id);
    await book(second.auth, eventId, "retry-key-1").expect(201);
  });

  it.each([
    ["no key", undefined, { eventId: "1", quantity: 1 }],
    ["too many", "valid-key-1", { eventId: "1", quantity: 7 }],
    ["text id", "valid-key-1", { eventId: "abc", quantity: 1 }],
  ])("returns 400 for bad input: %s", async (_name, key, body) => {
    const user = await createUser();
    const req = api.post("/v1/bookings").set("authorization", user.auth);
    if (key) req.set("idempotency-key", key);
    const res = await req.send(body).expect(400);
    expect(res.type).toBe("application/problem+json");
  });

  it("saves an outbox event only when the booking is saved", async () => {
    const eventId = await createEvent(1);
    const user = await createUser();
    await book(user.auth, eventId, "outbox-key-1").expect(201);
    await book(user.auth, eventId, "outbox-key-2").expect(409);
    const { rows } = await pool.query("SELECT type FROM outbox");
    expect(rows).toEqual([{ type: "booking.held" }]);
  });
});

describe("paying", () => {
  async function held() {
    const eventId = await createEvent(5);
    const user = await createUser();
    const { body } = await book(user.auth, eventId, "pay-key-1", 2);
    const pay = (card: string, auth = user.auth) =>
      api.post(`/v1/bookings/${body.id}/pay`).set("authorization", auth).send({ card });
    return { eventId, user, id: body.id as string, pay };
  }

  it("confirms the booking, and paying again changes nothing", async () => {
    const { pay } = await held();
    expect((await pay("tok_visa").expect(200)).body.status).toBe("confirmed");
    expect((await pay("tok_visa").expect(200)).body.status).toBe("confirmed");
    const { rows } = await pool.query("SELECT type FROM outbox ORDER BY id");
    expect(rows.map((r) => r.type)).toEqual(["booking.held", "booking.confirmed"]);
  });

  it("keeps the hold when the card is declined, so another card can be tried", async () => {
    const { pay } = await held();
    await pay("tok_declined").expect(402);
    await pay("tok_visa").expect(200);
  });

  it("returns 503 and keeps the hold when the provider is down", async () => {
    const { pay } = await held();
    await pay("tok_outage").expect(503);
    await pay("tok_visa").expect(200);
  });

  it("hides other people's bookings behind a 404", async () => {
    const { pay, id } = await held();
    const stranger = await createUser();
    await pay("tok_visa", stranger.auth).expect(404);
    await api.get(`/v1/bookings/${id}`).set("authorization", stranger.auth).expect(404);
  });

  it("gives tickets back when a hold expires, once", async () => {
    const { eventId, id, pay } = await held();
    expect(await expireBooking(id)).toBe(false); // too early
    await pool.query("UPDATE bookings SET expires_at = now() - interval '1 second'");
    expect(await sweepBookings()).toBe(1);
    expect(await expireBooking(id)).toBe(false); // a repeated job does nothing
    expect(await available(eventId)).toBe(5);
    expect((await pay("tok_visa").expect(409)).body.code).toBe("hold_expired");
  });
});
