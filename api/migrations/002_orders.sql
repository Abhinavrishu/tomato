-- Orders, the idempotency keys that created them, and payment events already handled.
-- Applied by scripts/migrate.ts.

CREATE TABLE orders (
  id             UUID PRIMARY KEY,
  customer_id    UUID NOT NULL REFERENCES customers (id),
  restaurant_id  UUID NOT NULL REFERENCES restaurants (id),
  -- Empty until a rider accepts an offer (Phase 4).
  rider_id       UUID REFERENCES riders (id),
  status         TEXT NOT NULL DEFAULT 'PLACED'
    CHECK (status IN ('PLACED', 'ACCEPTED', 'READY', 'PICKED_UP', 'DELIVERED', 'CANCELLED')),
  payment_status TEXT NOT NULL DEFAULT 'UNPAID'
    CHECK (payment_status IN ('UNPAID', 'PAID', 'REFUND_DUE')),
  -- Paise, so always a whole number.
  total          INTEGER NOT NULL CHECK (total > 0),
  items          JSONB NOT NULL,
  drop_lat       DOUBLE PRECISION NOT NULL,
  drop_lng       DOUBLE PRECISION NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE idempotency_keys (
  customer_id  UUID NOT NULL,
  key          TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  -- DEFERRED: checked at COMMIT, so the key can be claimed before the order row exists.
  order_id     UUID NOT NULL REFERENCES orders (id) DEFERRABLE INITIALLY DEFERRED,
  -- Per customer, so two customers may pick the same key.
  PRIMARY KEY (customer_id, key)
);

CREATE TABLE payment_events (
  -- The provider's event id. As primary key it cannot be stored twice.
  id         TEXT PRIMARY KEY,
  order_id   UUID NOT NULL REFERENCES orders (id),
  amount     INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
