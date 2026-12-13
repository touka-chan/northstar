// Runs with Node's built-in test runner and TypeScript type stripping:
//   node --test src/lib/api-proxy.node-test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {
  buildClearSessionCookie,
  buildSessionCookie,
  buildUpstreamUrl,
  checkPathSegments,
  DEFAULT_SESSION_MAX_AGE,
  downstreamResponseHeaders,
  originAllowed,
  readCookie,
  rewriteLoginResponse,
  sessionMaxAge,
  upstreamRequestHeaders,
} from "./api-proxy.ts";

test("rejects traversal, schemes, encoded separators and control characters", () => {
  const bad = [
    [],
    [""],
    ["."],
    [".."],
    ["a", "..", "b"],
    ["%2e%2e"],
    ["%252e%252e"],
    ["..%2fetc"],
    ["a/b"],
    ["a\\b"],
    ["%2F"],
    ["%5C"],
    ["http:"],
    ["https://evil.example"],
    ["//evil.example"],
    ["a//b"],
    ["javascript:alert(1)"],
    ["a%00b"],
    ["%2500"],
  ];
  for (const segments of bad) {
    assert.notEqual(checkPathSegments(segments), null, `should reject ${JSON.stringify(segments)}`);
  }
});

test("accepts plain path segments", () => {
  const good = [
    ["health"],
    ["purchase-orders"],
    ["purchase-orders", "clx123"],
    ["invoices", "abc", "payments"],
    ["stock-counts", "a-b_c"],
    ["auth", "me"],
  ];
  for (const segments of good) {
    assert.equal(checkPathSegments(segments), null, `should accept ${JSON.stringify(segments)}`);
  }
});

test("builds the upstream URL from the fixed base, validated path and original query", () => {
  assert.equal(buildUpstreamUrl("http://localhost:3011/api", ["health"]), "http://localhost:3011/api/health");
  assert.equal(buildUpstreamUrl("http://localhost:3011/api/", ["a", "b"], "?x=1&y=2"), "http://localhost:3011/api/a/b?x=1&y=2");
  assert.equal(
    buildUpstreamUrl("https://api.example.com/api", ["products"], "search=KB%20USB"),
    "https://api.example.com/api/products?search=KB%20USB"
  );
  assert.equal(buildUpstreamUrl("http://localhost:3011/api", ["a b"]), "http://localhost:3011/api/a%20b");
});

test("forwards only allowlisted request headers and derives x-forwarded-for from CF-Connecting-IP", () => {
  const incoming = new Headers({
    "content-type": "application/json",
    accept: "application/json",
    "accept-language": "en-PH",
    authorization: "Bearer test",
    "user-agent": "node-test",
    cookie: "northstar-token=abc",
    origin: "https://evil.example",
    referer: "https://evil.example/",
    host: "evil.example",
    "x-forwarded-for": "6.6.6.6",
    "x-forwarded-host": "evil.example",
    forwarded: "for=6.6.6.6",
    "idempotency-key": "k1",
    "cf-connecting-ip": "203.0.113.7",
  });
  const forwarded = upstreamRequestHeaders(incoming);
  assert.deepEqual(
    [...forwarded.keys()].sort(),
    ["accept", "accept-language", "authorization", "content-type", "user-agent", "x-forwarded-for"]
  );
  assert.equal(forwarded.get("x-forwarded-for"), "203.0.113.7");
  for (const dropped of ["cookie", "origin", "referer", "host", "x-forwarded-host", "forwarded", "idempotency-key"]) {
    assert.equal(forwarded.get(dropped), null, `should drop ${dropped}`);
  }
});

test("sets no x-forwarded-for when CF-Connecting-IP is absent", () => {
  const forwarded = upstreamRequestHeaders(new Headers({ accept: "text/plain" }));
  assert.equal(forwarded.get("x-forwarded-for"), null);
  assert.equal(forwarded.get("accept"), "text/plain");
});

test("drops client-supplied x-proxy-auth and x-client-ip", () => {
  const incoming = new Headers({
    "x-proxy-auth": "client-chosen",
    "x-client-ip": "198.51.100.1",
    "cf-connecting-ip": "203.0.113.9",
  });
  const forwarded = upstreamRequestHeaders(incoming);
  assert.equal(forwarded.get("x-proxy-auth"), null);
  assert.equal(forwarded.get("x-client-ip"), null);
  assert.equal(forwarded.get("x-forwarded-for"), "203.0.113.9");
});

test("adds the proxy headers only with a server-side secret and a valid CF-Connecting-IP", () => {
  const secret = "server-side-secret-value";
  const valid = upstreamRequestHeaders(new Headers({ "cf-connecting-ip": "203.0.113.9", "x-proxy-auth": "client-chosen" }), secret);
  assert.equal(valid.get("x-proxy-auth"), secret);
  assert.equal(valid.get("x-client-ip"), "203.0.113.9");

  const invalid = upstreamRequestHeaders(new Headers({ "cf-connecting-ip": "not-an-ip" }), secret);
  assert.equal(invalid.get("x-proxy-auth"), secret);
  assert.equal(invalid.get("x-client-ip"), null);

  const missing = upstreamRequestHeaders(new Headers({}), secret);
  assert.equal(missing.get("x-proxy-auth"), secret);
  assert.equal(missing.get("x-client-ip"), null);

  const noSecret = upstreamRequestHeaders(new Headers({ "cf-connecting-ip": "203.0.113.9" }));
  assert.equal(noSecret.get("x-proxy-auth"), null);
  assert.equal(noSecret.get("x-client-ip"), null);
});

test("copies only allowlisted response headers and forces no-store", () => {
  const upstream = new Headers({
    "content-type": "application/json",
    "set-cookie": "northstar-token=abc; Path=/",
    "cache-control": "public, max-age=60",
    "retry-after": "30",
    connection: "keep-alive",
    "transfer-encoding": "chunked",
    "x-upstream": "1",
  });
  const response = downstreamResponseHeaders(upstream);
  assert.equal(response.get("content-type"), "application/json");
  assert.equal(response.get("cache-control"), "no-store");
  assert.equal(response.get("retry-after"), "30");
  for (const dropped of ["set-cookie", "connection", "transfer-encoding", "x-upstream"]) {
    assert.equal(response.get(dropped), null, `should drop ${dropped}`);
  }
});

const jwt = (payload) =>
  [
    Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url"),
    Buffer.from(JSON.stringify(payload)).toString("base64url"),
    "signature",
  ].join(".");

test("builds the session cookie for https and http with the exp-based Max-Age", () => {
  const now = 1_700_000_000_000;
  const token = jwt({ exp: now / 1000 + 3600 });
  const secure = buildSessionCookie(token, true, now);
  assert.match(secure, /^__Host-northstar_session=[^.]+\./);
  assert.match(secure, /; HttpOnly;/);
  assert.match(secure, /; SameSite=Lax;/);
  assert.match(secure, /; Path=\/;/);
  assert.match(secure, /; Max-Age=3600/);
  assert.match(secure, /; Secure$/);
  assert.doesNotMatch(secure, /Domain=/);

  const plain = buildSessionCookie(token, false, now);
  assert.match(plain, /^northstar_session=/);
  assert.doesNotMatch(plain, /Secure/);
});

test("falls back to 8 hours when the token is malformed or has no exp", () => {
  const now = 1_700_000_000_000;
  assert.equal(sessionMaxAge("not-a-jwt", now), DEFAULT_SESSION_MAX_AGE);
  assert.equal(sessionMaxAge(jwt({ sub: "u" }), now), DEFAULT_SESSION_MAX_AGE);
  assert.equal(sessionMaxAge(jwt({ exp: "soon" }), now), DEFAULT_SESSION_MAX_AGE);
  assert.equal(sessionMaxAge(jwt({ exp: now / 1000 - 10 }), now), 0);
});

test("clears the cookie with the same name and attributes", () => {
  assert.equal(
    buildClearSessionCookie(true),
    "__Host-northstar_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0; Secure"
  );
  assert.equal(buildClearSessionCookie(false), "northstar_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0");
});

test("reads only the exact cookie name", () => {
  assert.equal(readCookie("a=1; northstar_session=abc; b=2", "northstar_session"), "abc");
  assert.equal(readCookie("northstar_session_extra=abc", "northstar_session"), null);
  assert.equal(readCookie(null, "northstar_session"), null);
  assert.equal(readCookie("northstar_session=", "northstar_session"), null);
});

test("requires the Worker origin on unsafe methods", () => {
  const origin = "https://northstar.example.workers.dev";
  assert.equal(originAllowed("POST", origin, origin), true);
  assert.equal(originAllowed("PATCH", origin, origin), true);
  assert.equal(originAllowed("POST", "https://evil.example", origin), false);
  assert.equal(originAllowed("DELETE", null, origin), false);
  assert.equal(originAllowed("POST", "not a url", origin), false);
  assert.equal(originAllowed("GET", null, origin), true);
  assert.equal(originAllowed("HEAD", "https://evil.example", origin), true);
});

test("injects the cookie token only when the client sent no Authorization", () => {
  const withCookie = upstreamRequestHeaders(new Headers({}), undefined, "cookie-token");
  assert.equal(withCookie.get("authorization"), "Bearer cookie-token");

  const clientWins = upstreamRequestHeaders(new Headers({ authorization: "Bearer client-token" }), undefined, "cookie-token");
  assert.equal(clientWins.get("authorization"), "Bearer client-token");

  const noCookie = upstreamRequestHeaders(new Headers({}), undefined, null);
  assert.equal(noCookie.get("authorization"), null);
});

test("strips accessToken from a 2xx JSON login body and sets the cookie", () => {
  const now = 1_700_000_000_000;
  const token = jwt({ exp: now / 1000 + 60 });
  const result = rewriteLoginResponse(
    201,
    "application/json; charset=utf-8",
    JSON.stringify({ accessToken: token, tokenType: "Bearer", expiresAt: "x", user: { id: "u" } }),
    false,
    now
  );
  assert.equal(result.setCookie, `northstar_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=60`);
  const body = JSON.parse(result.body);
  assert.equal(body.accessToken, undefined);
  assert.deepEqual(body, { tokenType: "Bearer", expiresAt: "x", user: { id: "u" } });
});

test("passes non-2xx, non-JSON and tokenless login bodies through untouched", () => {
  const body = JSON.stringify({ message: "Invalid email or password" });
  assert.deepEqual(rewriteLoginResponse(401, "application/json", body, false), { body, setCookie: null });
  assert.deepEqual(rewriteLoginResponse(201, "text/plain", "hello", false), { body: "hello", setCookie: null });
  const tokenless = JSON.stringify({ ok: true });
  assert.deepEqual(rewriteLoginResponse(200, "application/json", tokenless, false), { body: tokenless, setCookie: null });
});
