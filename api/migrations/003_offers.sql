CREATE TABLE offers (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id   UUID NOT NULL REFERENCES orders (id),
  rider_id   UUID NOT NULL REFERENCES riders (id),
  status     TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'ACCEPTED', 'EXPIRED', 'RELEASED', 'COMPLETED')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX one_live_offer_per_order ON offers (order_id)
  WHERE status IN ('PENDING', 'ACCEPTED');

CREATE INDEX pending_offers_by_rider ON offers (rider_id) WHERE status = 'PENDING';

ALTER TABLE orders ADD COLUMN dispatch_after TIMESTAMPTZ;
