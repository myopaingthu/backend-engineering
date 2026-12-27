/**
 * The on-sale rush. Start the API (npm start), then:  npm run rush
 * 500 buyers try to get one of 100 tickets at the same moment, and 1 in 5 double-clicks.
 */
import { randomUUID } from "node:crypto";
import { pool } from "../src/db/pool.ts";
import { signAccessToken } from "../src/modules/auth/tokens.ts";

const base = `http://localhost:${process.env.PORT ?? 3000}`;
const BUYERS = Number(process.argv[2] ?? 500);
const TICKETS = Number(process.argv[3] ?? 100);

const run = randomUUID().slice(0, 8);
const users = (await pool.query<{ id: string }>(
  `INSERT INTO users (email, password_hash) SELECT $1 || n || '@rush.dev', 'x' FROM generate_series(1, $2::int) n RETURNING id`,
  [`${run}-`, BUYERS])).rows;
const eventId = (await pool.query<{ id: string }>(
  `INSERT INTO events (organizer_id, name, venue, starts_at, price_cents, capacity, available)
   VALUES ($1, 'The big one', 'Arena', now() + interval '30 days', 9900, $2, $2) RETURNING id`,
  [users[0]!.id, TICKETS])).rows[0]!.id;

const latencies: number[] = [];
const outcomes: Record<string, number> = {};
async function buy(userId: string, key: string, token: string) {
  const start = performance.now();
  const res = await fetch(`${base}/v1/bookings`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}`, "idempotency-key": key },
    body: JSON.stringify({ eventId, quantity: 1 }),
  });
  const body = await res.json() as { code?: string };
  latencies.push(performance.now() - start);
  const outcome = res.headers.get("idempotent-replayed") ? "201 replayed" : `${res.status} ${body.code ?? "held"}`;
  outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
}

const tokens = await Promise.all(users.map((u) => signAccessToken({ id: u.id, role: "customer" })));
const start = performance.now();
await Promise.all(users.flatMap((u, i) => {
  const key = randomUUID();
  const once = buy(u.id, key, tokens[i]!);
  return i % 5 === 0 ? [once, buy(u.id, key, tokens[i]!)] : [once];
}));
const seconds = (performance.now() - start) / 1000;

latencies.sort((a, b) => a - b);
const p = (q: number) => `${Math.round(latencies[Math.floor(latencies.length * q)]!)}ms`;
const db = (await pool.query(
  `SELECT available, (SELECT sum(quantity)::int FROM bookings WHERE event_id = e.id) AS booked FROM events e WHERE id = $1`,
  [eventId])).rows[0];
console.log(`${BUYERS} buyers, ${TICKETS} tickets, ${latencies.length} requests in ${seconds.toFixed(2)}s`);
console.table(outcomes);
console.log(`latency  p50 ${p(0.5)}  p95 ${p(0.95)}  p99 ${p(0.99)}`);
console.log(`database available=${db.available} booked=${db.booked}  ${db.booked <= TICKETS ? "NOT OVERSOLD" : "OVERSOLD!"}`);
await pool.end();
