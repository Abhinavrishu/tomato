// POST /api/payments/webhook: the payment provider tells us a payment succeeded.
// No login token: the X-Signature header proves who is calling.
import { getConfig } from "../../../../lib/config.ts";
import { AppError, errorResponse, methodNotAllowed } from "../../../../lib/errors.ts";
import { paymentEventSchema, recordPayment } from "../../../../modules/payments/record-payment.ts";
import { assertValidSignature } from "../../../../modules/payments/signature.ts";

// Parses only after the signature has been checked.
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError(400, "INVALID_JSON", "The request body must be valid JSON");
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    // The signature covers the exact bytes sent, so read the text before parsing it.
    const rawBody = await request.text();
    const header = request.headers.get("x-signature");
    assertValidSignature(rawBody, header, getConfig().WEBHOOK_SECRET);
    const event = paymentEventSchema.parse(parseJson(rawBody));
    const isNew = await recordPayment(event);
    // A duplicate is still 200, or the provider would keep retrying.
    return Response.json({ received: true, duplicate: !isNew });
  } catch (error) {
    return errorResponse(error);
  }
}

export {
  methodNotAllowed as GET,
  methodNotAllowed as PUT,
  methodNotAllowed as PATCH,
  methodNotAllowed as DELETE,
};
