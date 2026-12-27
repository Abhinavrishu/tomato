import { z } from "zod";

export const evalActorsRequestSchema = z.object({
  riders: z.int().min(0).max(500),
  restaurants: z.int().min(0).max(100),
  customers: z.int().min(0).max(500),
  near: z.object({
    lat: z.number().min(-85).max(85),
    lng: z.number().min(-180).max(180),
  }),
  rider_capacity: z.int().min(1).max(10),
});

const actorWithTokenSchema = z.object({ id: z.uuid(), token: z.string() });

export const evalActorsResponseSchema = z.object({
  riders: z.array(actorWithTokenSchema.extend({ capacity: z.int() })),
  restaurants: z.array(actorWithTokenSchema),
  customers: z.array(actorWithTokenSchema),
});

export type EvalActorsRequest = z.infer<typeof evalActorsRequestSchema>;
export type EvalActorsResponse = z.infer<typeof evalActorsResponseSchema>;
