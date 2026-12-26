// Shape of a rider's location ping.
// Used by the location route, location.ts and openapi.ts.
import { z } from "zod";

export const locationPingSchema = z.object({
  // Redis GEO refuses latitudes beyond about 85 degrees.
  lat: z.number().min(-85).max(85),
  lng: z.number().min(-180).max(180),
  // When the phone measured the position (milliseconds since 1970). Optional.
  recorded_at: z.int().positive().optional(),
});

export type LocationPing = z.infer<typeof locationPingSchema>;
