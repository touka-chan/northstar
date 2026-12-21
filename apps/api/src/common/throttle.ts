/**
 * Per-route request limit for the global throttler. Production default is
 * 120/min; the e2e harnesses raise it through THROTTLE_LIMIT. An empty,
 * non-numeric or non-positive value falls back to the default so a typo can
 * never disable the limit.
 */
export const DEFAULT_THROTTLE_LIMIT = 120;

export function throttleLimit(value: string | undefined): number {
  if (value === undefined || value.trim() === "") return DEFAULT_THROTTLE_LIMIT;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_THROTTLE_LIMIT;
  return Math.floor(parsed);
}
