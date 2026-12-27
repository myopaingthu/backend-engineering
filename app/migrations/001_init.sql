CREATE TABLE users (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role          text NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'organizer')),
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- One row per refresh token ever issued. A family is one login; rotation adds rows to it.
CREATE TABLE refresh_tokens (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id  uuid NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  revoked_at timestamptz
);
CREATE INDEX refresh_tokens_family_idx ON refresh_tokens (family_id);

CREATE TABLE events (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organizer_id bigint NOT NULL REFERENCES users(id),
  name         text NOT NULL,
  venue        text NOT NULL,
  -- (3) = milliseconds, the precision of a JavaScript Date. With PostgreSQL's default microseconds,
  -- a page cursor that travels through JavaScript is slightly too early and repeats rows.
  starts_at    timestamptz(3) NOT NULL,
  price_cents  integer NOT NULL CHECK (price_cents >= 0),
  capacity     integer NOT NULL CHECK (capacity > 0),
  -- The last line of defence against overselling: the database itself refuses a negative number.
  available    integer NOT NULL CHECK (available >= 0 AND available <= capacity)
);
-- Matches the ORDER BY of the keyset-paginated list.
CREATE INDEX events_starts_at_id_idx ON events (starts_at, id);

CREATE TABLE bookings (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     bigint NOT NULL REFERENCES users(id),
  event_id    bigint NOT NULL REFERENCES events(id),
  quantity    integer NOT NULL CHECK (quantity BETWEEN 1 AND 6),
  total_cents integer NOT NULL,
  status      text NOT NULL DEFAULT 'held' CHECK (status IN ('held', 'paying', 'confirmed', 'expired')),
  expires_at  timestamptz NOT NULL,
  payment_ref text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bookings_user_idx ON bookings (user_id, id DESC);
-- Partial index: the expiry sweep only ever looks at unfinished bookings.
CREATE INDEX bookings_unfinished_idx ON bookings (expires_at) WHERE status IN ('held', 'paying');

CREATE TABLE idempotency_keys (
  user_id      bigint NOT NULL REFERENCES users(id),
  key          text NOT NULL,
  request_hash text NOT NULL,
  response     jsonb,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);

CREATE TABLE outbox (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  type         text NOT NULL,
  payload      jsonb NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz
);
CREATE INDEX outbox_unpublished_idx ON outbox (id) WHERE published_at IS NULL;
