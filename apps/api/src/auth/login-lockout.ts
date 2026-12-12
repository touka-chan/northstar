import { randomBytes } from "node:crypto";
import { hashPassword } from "./password";

/** Per-account login lockout policy. Change these two values together. */
export const LOGIN_LOCKOUT = {
  maxFailedAttempts: 5,
  lockDurationMs: 15 * 60_000,
} as const;

let dummyHash: Promise<string> | undefined;

/**
 * A real Argon2id hash of a random, discarded password. Unknown, inactive and
 * locked accounts verify against it so those responses take the same hashing
 * time as a normal bad-password attempt (no user enumeration via timing).
 */
export function dummyPasswordHash(): Promise<string> {
  if (!dummyHash) {
    dummyHash = hashPassword(randomBytes(32).toString("hex"));
  }
  return dummyHash;
}
