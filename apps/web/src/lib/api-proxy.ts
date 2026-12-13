/**
 * Pure helpers for the same-origin API proxy at /api/[...path].
 *
 * The client can never choose the upstream host: the URL is the fixed base
 * plus the validated path segments and the original query string. Headers are
 * copied from an allowlist only.
 */

/** Request headers forwarded to the API (the API reads authorization and user-agent; the rest are transport). */
export const FORWARDED_REQUEST_HEADERS = [
  "content-type",
  "accept",
  "accept-language",
  "authorization",
  "user-agent",
] as const;

/** Response headers copied back to the browser. cache-control is always no-store. */
export const FORWARDED_RESPONSE_HEADERS = ["content-type", "retry-after"] as const;

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/** Decodes up to three times so double-encoded traversal is still visible. */
function fullyDecode(segment: string): string | null {
  let value = segment;
  for (let round = 0; round < 3; round += 1) {
    let next: string;
    try {
      next = decodeURIComponent(value);
    } catch {
      return null;
    }
    if (next === value) return value;
    value = next;
  }
  return value;
}

/**
 * Returns an error message when any path segment is unsafe, or null when all
 * segments are plain path names.
 */
export function checkPathSegments(segments: string[]): string | null {
  if (segments.length === 0) return "empty path";
  for (const segment of segments) {
    if (!segment || segment === "." || segment === "..") return "invalid path segment";
    if (CONTROL_CHARS.test(segment)) return "invalid path segment";
    const decoded = fullyDecode(segment);
    if (decoded === null) return "invalid path segment";
    if (!decoded || decoded === "." || decoded === "..") return "invalid path segment";
    if (decoded.includes("/") || decoded.includes("\\")) return "invalid path segment";
    if (decoded.includes("//") || SCHEME.test(decoded)) return "invalid path segment";
    if (CONTROL_CHARS.test(decoded)) return "invalid path segment";
  }
  return null;
}

/** Appends the validated segments (re-encoded) and the original query to the base. */
export function buildUpstreamUrl(base: string, segments: string[], search = ""): string {
  const root = base.replace(/\/+$/, "");
  const path = segments.map((segment) => encodeURIComponent(segment)).join("/");
  const query = search && !search.startsWith("?") ? `?${search}` : search;
  return `${root}/${path}${query}`;
}

/**
 * Copy only the allowlisted request headers. The client IP is taken from
 * CF-Connecting-IP (set by Cloudflare) and sent upstream as X-Forwarded-For;
 * every client-supplied forwarding header is dropped.
 */
export function upstreamRequestHeaders(headers: Headers): Headers {
  const forwarded = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = headers.get(name);
    if (value !== null) forwarded.set(name, value);
  }
  const clientIp = headers.get("cf-connecting-ip");
  if (clientIp) forwarded.set("x-forwarded-for", clientIp);
  return forwarded;
}

/** Copy only the allowlisted response headers, forcing no-store caching. */
export function downstreamResponseHeaders(headers: Headers): Headers {
  const forwarded = new Headers();
  for (const name of FORWARDED_RESPONSE_HEADERS) {
    const value = headers.get(name);
    if (value !== null) forwarded.set(name, value);
  }
  forwarded.set("cache-control", "no-store");
  return forwarded;
}
