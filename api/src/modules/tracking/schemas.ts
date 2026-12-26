// The shape of one tracking event, and of the order reply that carries the tracking token.
// Used by snapshot.ts, openapi.ts and tests.
import { z } from "zod";
import { orderResponseSchema, orderStatusSchema } from "../orders/schemas.ts";

export const snapshotSchema = z.object({
  order_id: z.uuid(),
  status: orderStatusSchema,
  rider_id: z.uuid().nullable(),
  rider_location: z.object({ lat: z.number(), lng: z.number() }).nullable(),
  eta_seconds: z.int().nullable(),
});

export const trackedOrderSchema = orderResponseSchema.extend({ track_token: z.string() });

export type Snapshot = z.infer<typeof snapshotSchema>;
