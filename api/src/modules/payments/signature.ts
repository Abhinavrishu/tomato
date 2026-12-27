import { createHmac, timingSafeEqual } from "node:crypto";
import { AppError } from "../../lib/errors.ts";

const MAX_AGE_SECONDS = 300;

export function assertValidSignature(
  rawBody: string, header: string | null, secret: string,
): void {
  const match = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(header ?? "");
  if (match === null) {
    throw new AppError(401, "BAD_SIGNATURE", "X-Signature is missing or malformed");
  }
  const [, timestamp, received] = match;
  const expected = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
  if (!timingSafeEqual(Buffer.from(received), Buffer.from(expected))) {
    throw new AppError(401, "BAD_SIGNATURE", "The signature does not match");
  }
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > MAX_AGE_SECONDS) {
    throw new AppError(401, "STALE_SIGNATURE", "The signature is older than 5 minutes");
  }
}
