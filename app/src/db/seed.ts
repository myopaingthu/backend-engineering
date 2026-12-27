import { hash } from "@node-rs/argon2";
import { pool } from "./pool.ts";

const password = await hash("password123");
const { rows } = await pool.query<{ id: string }>(
  `INSERT INTO users (email, password_hash, role) VALUES
     ('organizer@example.com', $1, 'organizer'), ('customer@example.com', $1, 'customer')
   ON CONFLICT (email) DO UPDATE SET email = excluded.email RETURNING id`,
  [password],
);
await pool.query(
  `INSERT INTO events (organizer_id, name, venue, starts_at, price_cents, capacity, available)
   SELECT $1, 'Concert ' || n, 'Hall ' || (n % 5 + 1), now() + n * interval '1 day', 2500 + n * 100, 100, 100
   FROM generate_series(1, 40) AS n`,
  [rows[0]!.id],
);
console.log("Seeded 2 users (password: password123) and 40 events");
await pool.end();
