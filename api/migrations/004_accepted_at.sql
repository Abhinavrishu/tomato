-- When the restaurant (or a payment) accepted the order. Preparation is counted from here.
ALTER TABLE orders ADD COLUMN accepted_at TIMESTAMPTZ;
