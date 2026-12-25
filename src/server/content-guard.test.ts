import assert from "node:assert/strict";
import test from "node:test";
import { authenticate, contentUnavailableResponse, jsonResponse, unauthorizedResponse } from "./content-guard.ts";
import { signContentToken } from "./jwt.ts";

const SECRET = "content-guard-test-secret-at-least-32-characters";
const originalSecret = process.env.LICENSE_JWT_SECRET;

test("content guard: missing token is 503 when the HMAC secret is not configured", async () => {
  delete process.env.LICENSE_JWT_SECRET;
  const result = await authenticate(new Request("https://optimus.test/content/pathologies/test.json"));
  assert.deepEqual(result, { ok: false, reason: "unconfigured" });
  const response = contentUnavailableResponse();
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("vary"), "Authorization, Cookie");
});

test("content guard: missing and invalid tokens are indistinguishable 401 responses", async () => {
  process.env.LICENSE_JWT_SECRET = SECRET;
  const missing = await authenticate(new Request("https://optimus.test/content/signes/test.json"));
  const invalid = await authenticate(new Request("https://optimus.test/content/signes/test.json", {
    headers: { authorization: "Bearer not-a-jwt" },
  }));
  assert.deepEqual(missing, { ok: false, reason: "missing" });
  assert.deepEqual(invalid, { ok: false, reason: "invalid" });
  const response = unauthorizedResponse();
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "unauthorized" });
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("content guard: accepts a valid bearer token and HttpOnly-session cookie", async () => {
  process.env.LICENSE_JWT_SECRET = SECRET;
  const signed = await signContentToken("fixture-license");
  assert.ok(signed);
  const bearer = await authenticate(new Request("https://optimus.test/content/decks/_catalog.json", {
    headers: { authorization: `Bearer ${signed.token}` },
  }));
  assert.equal(bearer.ok, true);
  if (bearer.ok) assert.equal(bearer.claims.licenseId, "fixture-license");

  const cookie = await authenticate(new Request("https://optimus.test/content/decks/_catalog.json", {
    headers: { cookie: `optimus_session=${encodeURIComponent(signed.token)}; Path=/; HttpOnly` },
  }));
  assert.equal(cookie.ok, true);
  if (cookie.ok) assert.equal(cookie.claims.licenseId, "fixture-license");
});

test("content guard: expired token is rejected", async () => {
  process.env.LICENSE_JWT_SECRET = SECRET;
  const expired = await signContentToken("expired-license", Date.now() - 2 * 60 * 60 * 1000);
  assert.ok(expired);
  const result = await authenticate(new Request("https://optimus.test/content/pathologies/test.json", {
    headers: { authorization: `Bearer ${expired.token}` },
  }));
  assert.deepEqual(result, { ok: false, reason: "invalid" });
});

test("JSON responses enforce no-store for errors and private cache for protected success", async () => {
  const denied = jsonResponse({ error: "unauthorized" }, 401);
  assert.equal(denied.headers.get("cache-control"), "no-store");
  assert.equal(denied.headers.get("vary"), "Authorization, Cookie");
  assert.equal(denied.headers.get("x-content-type-options"), "nosniff");

  const allowed = jsonResponse({ id: "fixture" }, 200);
  assert.equal(allowed.headers.get("cache-control"), "private, max-age=60");
  assert.equal(allowed.headers.get("vary"), "Authorization, Cookie");
  assert.deepEqual(await allowed.json(), { id: "fixture" });
});

// Restore process-global configuration so this file does not leak state.
test("restore original secret after guard contract tests", () => {
  if (originalSecret === undefined) delete process.env.LICENSE_JWT_SECRET;
  else process.env.LICENSE_JWT_SECRET = originalSecret;
});
