import type { Server } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import { createSubscriber } from "./lib/redis.ts";

export const AVAILABILITY_CHANNEL = "availability";
export type AvailabilityMessage = { eventId: string; available: number };

/**
 * Live ticket counts at ws://host/ws?eventId=42. The worker publishes to Redis; every web
 * instance is subscribed and forwards the message to the browsers connected to *it*.
 */
export async function attachRealtime(server: Server): Promise<() => Promise<void>> {
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 1024 });
  const rooms = new Map<string, Set<WebSocket>>();
  const alive = new WeakSet<WebSocket>();

  wss.on("connection", (socket, req) => {
    const eventId = new URL(req.url ?? "/", "http://localhost").searchParams.get("eventId");
    if (!eventId || !/^\d{1,18}$/.test(eventId)) return socket.close(1008, "eventId is required");
    const room = rooms.get(eventId) ?? new Set();
    rooms.set(eventId, room.add(socket));
    alive.add(socket);
    socket.on("pong", () => alive.add(socket));
    socket.on("error", () => socket.terminate());
    socket.on("close", () => {
      room.delete(socket);
      if (room.size === 0) rooms.delete(eventId);
    });
  });

  // A laptop that went to sleep never says goodbye. No pong since the last ping: drop it.
  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (!alive.has(socket)) { socket.terminate(); continue; }
      alive.delete(socket);
      socket.ping();
    }
  }, 30_000);

  const subscriber = createSubscriber();
  await subscriber.subscribe(AVAILABILITY_CHANNEL);
  subscriber.on("message", (_channel, raw) => {
    const { eventId } = JSON.parse(raw) as AvailabilityMessage;
    for (const socket of rooms.get(eventId) ?? []) {
      // Skip a client that is not reading: it only needs the newest number anyway.
      if (socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 64 * 1024) socket.send(raw);
    }
  });

  return async () => {
    clearInterval(heartbeat);
    for (const socket of wss.clients) socket.close(1001, "server restarting");
    wss.close();
    await subscriber.quit().catch(() => {});
  };
}
