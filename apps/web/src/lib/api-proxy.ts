/**
 * Pure helpers for the same-origin API proxy at /api/[...path].
 *
 * The client can never choose the upstream host: the URL is the fixed base
 * plus the validated path segments and the original query string. Headers are
 * copied from an allowlist only.
 */
import { isIP } from "node:net";

/** Request headers the API trusts only together with the shared secret. */
export const PROXY_AUTH_HEADER = "x-proxy-auth";
export const CLIENT_IP_HEADER = "x-client-ip";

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

/* Cookie login mode (NEXT_PUBLIC_COOKIE_AUTH=1) --------------------- */

export const SESSION_COOKIE = "northstar_session";
/** Host-prefixed name requires Secure, Path=/ and no Domain. */
export const SECURE_SESSION_COOKIE = `__Host-${SESSION_COOKIE}`;
export const DEFAULT_SESSION_MAX_AGE = 8 * 60 * 60;

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function sessionCookieName(isHttps: boolean): string {
  return isHttps ? SECURE_SESSION_COOKIE : SESSION_COOKIE;
}

/** Reads the `exp` claim without trusting the token for anything else. */
function jwtExpSeconds(token: string): number | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="))) as { exp?: unknown };
    return typeof payload.exp === "number" && Number.isFinite(payload.exp) ? payload.exp : null;
  } catch {
    return null;
  }
}

/** Seconds until the token's exp, or 8 hours when it is malformed or has none. */
export function sessionMaxAge(token: string, nowMs = Date.now()): number {
  const exp = jwtExpSeconds(token);
  if (exp === null) return DEFAULT_SESSION_MAX_AGE;
  return Math.max(0, Math.floor(exp - nowMs / 1000));
}

export function buildSessionCookie(token: string, isHttps: boolean, nowMs = Date.now()): string {
  const attributes = [
    `${sessionCookieName(isHttps)}=${token}`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/",
    `Max-Age=${sessionMaxAge(token, nowMs)}`,
  ];
  if (isHttps) attributes.push("Secure");
  return attributes.join("; ");
}

export function buildClearSessionCookie(isHttps: boolean): string {
  const attributes = [`${sessionCookieName(isHttps)}=`, "HttpOnly", "SameSite=Lax", "Path=/", "Max-Age=0"];
  if (isHttps) attributes.push("Secure");
  return attributes.join("; ");
}

/** Minimal cookie parser: returns the first exact-name match or null. */
export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim() || null;
  }
  return null;
}

/** CSRF: unsafe methods must carry an Origin equal to this Worker's own origin. */
export function originAllowed(method: string, origin: string | null, requestOrigin: string): boolean {
  if (!UNSAFE_METHODS.has(method.toUpperCase())) return true;
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(requestOrigin).origin;
  } catch {
    return false;
  }
}

/**
 * Removes accessToken from a 2xx JSON login body and turns it into a session
 * cookie. Anything else passes through byte for byte with no cookie.
 */
export function rewriteLoginResponse(
  status: number,
  contentType: string | null,
  body: string,
  isHttps: boolean,
  nowMs = Date.now()
): { body: string; setCookie: string | null } {
  if (status < 200 || status >= 300 || !contentType?.includes("application/json")) {
    return { body, setCookie: null };
  }
  try {
    const parsed = JSON.parse(body) as Record<string, unknown>;
    const token = parsed.accessToken;
    if (typeof token !== "string" || !token) return { body, setCookie: null };
    delete parsed.accessToken;
    return { body: JSON.stringify(parsed), setCookie: buildSessionCookie(token, isHttps, nowMs) };
  } catch {
    return { body, setCookie: null };
  }
}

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
 * every client-supplied forwarding header is dropped. With `proxySecret`, the
 * Worker also vouches for the client IP with X-Proxy-Auth / X-Client-IP.
 */
export function upstreamRequestHeaders(headers: Headers, proxySecret?: string, sessionToken?: string | null): Headers {
  const forwarded = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = headers.get(name);
    if (value !== null) forwarded.set(name, value);
  }
  // The cookie never goes upstream; its token becomes a bearer header only
  // when the client did not send its own Authorization header.
  if (sessionToken && !forwarded.has("authorization")) {
    forwarded.set("authorization", `Bearer ${sessionToken}`);
  }
  const clientIp = headers.get("cf-connecting-ip");
  if (clientIp) forwarded.set("x-forwarded-for", clientIp);
  if (proxySecret) {
    forwarded.set(PROXY_AUTH_HEADER, proxySecret);
    if (clientIp && isIP(clientIp) !== 0) forwarded.set(CLIENT_IP_HEADER, clientIp);
  }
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
