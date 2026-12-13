import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import type { Request } from "express";

/** Headers set by our own web proxy when it forwards API traffic. */
export const PROXY_AUTH_HEADER = "x-proxy-auth";
export const CLIENT_IP_HEADER = "x-client-ip";

export const MIN_PROXY_SECRET_LENGTH = 32;

/** Fails fast at startup when a configured secret is too short. Never prints the value. */
export function assertProxySecret(secret: string | undefined): void {
  if (secret && secret.length < MIN_PROXY_SECRET_LENGTH) {
    throw new Error(`PROXY_SHARED_SECRET must be at least ${MIN_PROXY_SECRET_LENGTH} characters`);
  }
}

/** Hashes both sides so the comparison is constant time and length-independent. */
function secretMatches(received: string, expected: string): boolean {
  const a = createHash("sha256").update(received).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * Effective client IP. A single x-client-ip value is believed only when
 * x-proxy-auth matches the configured shared secret; otherwise this is exactly
 * req.ip (which already honours TRUST_PROXY_HOPS).
 */
export function getClientIp(request: Request): string {
  const expected = process.env.PROXY_SHARED_SECRET;
  if (expected) {
    const auth = request.headers[PROXY_AUTH_HEADER];
    if (typeof auth === "string" && secretMatches(auth, expected)) {
      const supplied = request.headers[CLIENT_IP_HEADER];
      if (typeof supplied === "string" && isIP(supplied.trim()) !== 0) {
        return supplied.trim();
      }
    }
  }
  return request.ip ?? "";
}
