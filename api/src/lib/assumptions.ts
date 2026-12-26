// Every guess we made where the brief did not say. Change a guess here, in one place.
// Used by auth, eval actors and orders.

// The brief has no login, so tokens only come from /api/eval/actors and scripts/admin-token.ts.
export const TOKEN_LIFETIME = "24h";

// "Place riders and restaurants close to `near`" does not say how close.
export const EVAL_PLACEMENT_RADIUS_METERS = 1000;

// Money (order total and webhook amount) is a whole number of paise: Rs 1 = 100.
// Whole numbers avoid the rounding errors of decimals (0.1 + 0.2 is not exactly 0.3).

// POST /api/orders body:
//   { restaurant_id, items: [{ name, quantity, price }], drop: { lat, lng } }
// There is no menu table, so the server adds up the prices the client sends.

// A successful payment moves an order from PLACED to ACCEPTED.
// Asking for the status an order already has returns 200 and changes nothing.
// An admin can only cancel. Cancelling a paid order marks it REFUND_DUE.
// A wrong role or owner gets 403; the right role at the wrong moment gets 409.
// A second, different payment event for a paid order is recorded but changes nothing.

// A location ping is { lat, lng, recorded_at? }. recorded_at is milliseconds; without it we use
// the server time. There is no "go offline" endpoint: 60 seconds of silence means offline.

// Invalid input returns 400. The brief keeps 422 for a reused Idempotency-Key.

// Dispatch. A rider who was offered an order once is never asked about that order again,
// even if they are the only rider. It then waits until another rider comes near.
// "Release" means a pending or accepted offer ends because its order was cancelled.
// A rider who goes silent after accepting keeps the order.
// "Retry every 15s" is checked by the 5 second loop, so it takes 15 to 20 seconds.

// Tracking. The brief does not say how long preparation takes: we say 15 minutes from the
// moment the order is accepted, and zero once it is READY.
export const PREP_TIME_MINUTES = 15;
// The contract lists no endpoint for the tracking token, so GET /api/orders/:id returns it
// as track_token. It only has to last until the stream is opened.
export const TRACK_TOKEN_LIFETIME = "10m";
// The track endpoint also accepts a normal Authorization header, for scripts.

// Support. The brief gives no body: we take { question, order_id? } and reply
// { answer, source }, where source is "ai" or "template". Without order_id the template
// talks about the newest order.
export const SLOW_ACCEPT_MINUTES = 5;

// The contract has no way to list a restaurant's orders, so its screen could show nothing.
// We added GET /api/restaurants/:id/orders (read only).
