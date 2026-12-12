/**
 * Environment for e2e tests. The database is an embedded PostgreSQL started
 * by global-setup on a dedicated port, so tests never touch dev data and need
 * no Docker.
 */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://northstar:northstar@localhost:5434/northstar_test?schema=public";

process.env.DATABASE_URL = TEST_DATABASE_URL;

/** Embedded in one fixture at a time to force the audit insert to fail. */
export const AUDIT_FAIL_SENTINEL = "AUDIT-SENTINEL-";
process.env.JWT_SECRET = process.env.JWT_SECRET ?? "e2e-test-secret";
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN ?? "1h";
