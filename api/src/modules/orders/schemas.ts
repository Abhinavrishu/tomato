// Shapes of the order requests and replies.
// Used by the order routes, the order modules and openapi.ts.
import { z } from "zod";

export const orderStatusSchema = z.enum([
  "PLACED", "ACCEPTED", "READY", "PICKED_UP", "DELIVERED", "CANCELLED",
]);

const itemSchema = z.object({
  name: z.string().min(1).max(100),
  quantity: z.int().min(1).max(100),
  // Paise for one piece.
  price: z.int().min(1).max(10_000_000),
});

const pointSchema = z.object({
  lat: z.number().min(-85).max(85),
  lng: z.number().min(-180).max(180),
});

export const createOrderSchema = z.object({
  restaurant_id: z.uuid(),
  // At most 20 lines keeps the total inside what an INTEGER column can hold.
  items: z.array(itemSchema).min(1).max(20),
  drop: pointSchema,
});

export const changeStatusSchema = z.object({ status: orderStatusSchema });

export const orderResponseSchema = z.object({
  id: z.uuid(),
  status: orderStatusSchema,
  total: z.int(),
  payment_status: z.enum(["UNPAID", "PAID", "REFUND_DUE"]),
  customer_id: z.uuid(),
  restaurant_id: z.uuid(),
  rider_id: z.uuid().nullable(),
  items: z.array(itemSchema),
  drop: pointSchema,
});

export type OrderStatus = z.infer<typeof orderStatusSchema>;
export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type OrderResponse = z.infer<typeof orderResponseSchema>;
