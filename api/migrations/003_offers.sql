-- Offers: "order X is offered to rider Y". Applied by scripts/migrate.ts.

CREATE TABLE offers (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id   UUID NOT NULL REFERENCES orders (id),
  rider_id   UUID NOT NULL REFERENCES riders (id),
  -- PENDING and ACCEPTED are "live": the offer holds one of the rider's slots.
  status     TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'ACCEPTED', 'EXPIRED', 'RELEASED', 'COMPLETED')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Partial unique index: an order can have many old offers, but only one live one.
CREATE UNIQUE INDEX one_live_offer_per_order ON offers (order_id)
  WHERE status IN ('PENDING', 'ACCEPTED');

-- Riders ask for their pending offers again and again, so this lookup must be fast.
CREATE INDEX pending_offers_by_rider ON offers (rider_id) WHERE status = 'PENDING';

-- Set when no rider was found: do not try this order again before this time.
ALTER TABLE orders ADD COLUMN dispatch_after TIMESTAMPTZ;
