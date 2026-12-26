// The shapes of the offer responses, fixed by the API contract.
// Used by offers.ts, accept-offer.ts and openapi.ts.
import { z } from "zod";

export const offerSchema = z.object({ offer_id: z.uuid(), order_id: z.uuid() });
export const offersResponseSchema = z.object({ offers: z.array(offerSchema) });

export type Offer = z.infer<typeof offerSchema>;
export type OffersResponse = z.infer<typeof offersResponseSchema>;
