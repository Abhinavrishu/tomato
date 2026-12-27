import { z } from "zod";

export const locationPingSchema = z.object({
  lat: z.number().min(-85).max(85),
  lng: z.number().min(-180).max(180),
  recorded_at: z.int().positive().optional(),
});

export type LocationPing = z.infer<typeof locationPingSchema>;
