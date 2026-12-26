-- The three kinds of actors: customers, restaurants and riders.
-- Applied by scripts/migrate.ts. Orders come in Phase 2, offers in Phase 4.

CREATE TABLE customers (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE restaurants (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL,
  -- The pickup point. Dispatch searches for riders around it.
  lat        DOUBLE PRECISION NOT NULL,
  lng        DOUBLE PRECISION NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE riders (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL,
  capacity   INTEGER NOT NULL CHECK (capacity > 0),
  -- How many slots are taken: orders offered to or carried by this rider.
  load       INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- A safety net: even if our code has a bug, Postgres refuses an over-full rider.
  CHECK (load >= 0 AND load <= capacity)
);
