import { argon2id, argon2Verify } from "hash-wasm";
import { randomBytes } from "node:crypto";

/**
 * Argon2id password hashing (SRS §14.1). Parameters follow the OWASP minimum:
 * 19 MiB memory, 2 iterations, 1 lane.
 */
const PARAMS = {
  parallelism: 1,
  iterations: 2,
  memorySize: 19456,
  hashLength: 32,
} as const;

export async function hashPassword(password: string): Promise<string> {
  return argon2id({
    password,
    salt: randomBytes(16),
    ...PARAMS,
    outputType: "encoded",
  });
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  try {
    return await argon2Verify({ password, hash });
  } catch {
    return false;
  }
}
