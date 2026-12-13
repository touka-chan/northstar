// Runs with Node's built-in test runner and TypeScript type stripping:
//   node --test src/lib/api-proxy.node-test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {
  buildUpstreamUrl,
  checkPathSegments,
  downstreamResponseHeaders,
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
