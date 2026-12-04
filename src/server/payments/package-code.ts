import { createHmac, timingSafeEqual } from "node:crypto";

export function packageCode(reference: string, bookingKeyHash: string) {
  return reference + "." + createHmac("sha256", bookingKeyHash).update("package-redemption-v1:" + reference).digest("hex");
}

export function matchesCode(value: string, expected: string) {
  const a = Buffer.from(value), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
