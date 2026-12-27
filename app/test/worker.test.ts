import { createServer } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { createApp } from "../src/app.ts";
import { relayOutbox } from "../src/lib/outbox.ts";
import { emails, holds } from "../src/queues.ts";
import { attachRealtime } from "../src/realtime.ts";
import { startWorkers, stopWorkers } from "../src/worker.ts";
import { api, book, createEvent, createUser, useCleanState } from "./helpers.ts";

const server = createServer(createApp());
let closeRealtime: () => Promise<void>;
beforeAll(async () => {
  closeRealtime = await attachRealtime(server);
  server.listen(0);
  await once(server, "listening");
  startWorkers();
});
afterAll(async () => {
  await closeRealtime();
  await stopWorkers();
  server.close();
});
useCleanState();

it("carries a booking through outbox, queue, email and WebSocket", async () => {
  const eventId = await createEvent(5);
  const user = await createUser();
  const socket = new WebSocket(`ws://localhost:${(server.address() as AddressInfo).port}/ws?eventId=${eventId}`);
  await once(socket, "open");
  const messages: unknown[] = [];
  socket.on("message", (raw) => messages.push(JSON.parse(String(raw))));

  const { body } = await book(user.auth, eventId, "worker-key-1", 2).expect(201);
  await api.post(`/v1/bookings/${body.id}/pay`).set("authorization", user.auth).send({ card: "tok_visa" }).expect(200);
  expect(await relayOutbox()).toBe(2);
  expect(await relayOutbox()).toBe(0); // nothing is published twice

  await vi.waitFor(async () => {
    expect(messages).toContainEqual({ eventId, available: 3 });
    expect(await holds.getJob(`expire-${body.id}`)).toBeDefined();
    expect((await emails.getJob(`ticket-${body.id}`))?.returnvalue).toBeNull(); // null = finished, undefined = not yet
  }, { timeout: 5_000 });
  socket.close();
});
