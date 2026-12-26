-- The restaurant screen asks for its newest orders again and again, so index that lookup.
CREATE INDEX orders_by_restaurant ON orders (restaurant_id, created_at DESC);
