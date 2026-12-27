CREATE TABLE orders (
  id             UUID PRIMARY KEY,
  customer_id    UUID NOT NULL REFERENCES customers (id),
  restaurant_id  UUID NOT NULL REFERENCES restaurants (id),
  rider_id       UUID REFERENCES riders (id),
  status         TEXT NOT NULL DEFAULT 'PLACED'
    CHECK (status IN ('PLACED', 'ACCEPTED', 'READY', 'PICKED_UP', 'DELIVERED', 'CANCELLED')),
  payment_status TEXT NOT NULL DEFAULT 'UNPAID'
    CHECK (payment_status IN ('UNPAID', 'PAID', 'REFUND_DUE')),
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
  order_id     UUID NOT NULL REFERENCES orders (id) DEFERRABLE INITIALLY DEFERRED,
  PRIMARY KEY (customer_id, key)
);

CREATE TABLE payment_events (
  id         TEXT PRIMARY KEY,
  order_id   UUID NOT NULL REFERENCES orders (id),
  amount     INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
