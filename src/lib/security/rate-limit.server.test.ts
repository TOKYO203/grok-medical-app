import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import {
  consumeGlobalBudget,
  rateLimitRequest,
  readDailyBudgetLimit,
} from "./rate-limit.server.ts";

const ENV_KEYS = [
  "NODE_ENV",
  "UPSTASH_REDIS_REST_URL",
  "UPSTASH_REDIS_REST_TOKEN",
  "RATE_LIMIT_SALT",
] as const;

function isolateEnvironment(t: TestContext) {
  const previous = Object.fromEntries(
    ENV_KEYS.map((key) => [key, process.env[key]]),
  ) as Record<(typeof ENV_KEYS)[number], string | undefined>;

  t.after(() => {
    for (const key of ENV_KEYS) {
      const value = previous[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  delete process.env.RATE_LIMIT_SALT;
}

test("global AI budget fails closed in production when Upstash is not configured", async (t) => {
  isolateEnvironment(t);
  process.env.NODE_ENV = "production";

  const result = await consumeGlobalBudget("test-missing-store", 10);

  assert.equal(result.ok, false);
  assert.equal(result.available, false);
  assert.equal(result.remaining, 0);
});

test("global AI budget fails closed when Upstash request fails", async (t) => {
  isolateEnvironment(t);
  process.env.NODE_ENV = "production";
  process.env.UPSTASH_REDIS_REST_URL = "https://redis.example.test";
  process.env.UPSTASH_REDIS_REST_TOKEN = "test-token";
  t.mock.method(globalThis, "fetch", async () => {
    throw new Error("upstash unavailable");
  });

  const result = await consumeGlobalBudget("test-store-error", 10);

  assert.equal(result.ok, false);
  assert.equal(result.available, false);
});

test("global AI budget fails closed on a partial Upstash pipeline error", async (t) => {
  isolateEnvironment(t);
  process.env.NODE_ENV = "production";
  process.env.UPSTASH_REDIS_REST_URL = "https://redis.example.test";
  process.env.UPSTASH_REDIS_REST_TOKEN = "test-token";
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        JSON.stringify([
          { result: 1 },
          { error: "PEXPIRE failed" },
          { result: 60_000 },
        ]),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
  );

  const result = await consumeGlobalBudget("test-pipeline-error", 10);

  assert.equal(result.ok, false);
  assert.equal(result.available, false);
});

test("global AI budget fails closed when the Upstash expiry result is missing", async (t) => {
  isolateEnvironment(t);
  process.env.NODE_ENV = "production";
  process.env.UPSTASH_REDIS_REST_URL = "https://redis.example.test";
  process.env.UPSTASH_REDIS_REST_TOKEN = "test-token";
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        JSON.stringify([{ result: 1 }, {}, { result: 60_000 }]),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
  );

  const result = await consumeGlobalBudget("test-missing-expiry", 10);

  assert.equal(result.ok, false);
  assert.equal(result.available, false);
});

test("global AI budget rejects an invalid PEXPIRE result", async (t) => {
  isolateEnvironment(t);
  process.env.NODE_ENV = "production";
  process.env.UPSTASH_REDIS_REST_URL = "https://redis.example.test";
  process.env.UPSTASH_REDIS_REST_TOKEN = "test-token";
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        JSON.stringify([{ result: 1 }, { result: 2 }, { result: 60_000 }]),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
  );

  const result = await consumeGlobalBudget("test-invalid-expiry-result", 10);

  assert.equal(result.ok, false);
  assert.equal(result.available, false);
});

test("global AI budget rejects null values in the Upstash pipeline", async (t) => {
  isolateEnvironment(t);
  process.env.NODE_ENV = "production";
  process.env.UPSTASH_REDIS_REST_URL = "https://redis.example.test";
  process.env.UPSTASH_REDIS_REST_TOKEN = "test-token";
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        JSON.stringify([{ result: 1 }, { result: null }, { result: 60_000 }]),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
  );

  const result = await consumeGlobalBudget("test-null-pipeline-result", 10);

  assert.equal(result.ok, false);
  assert.equal(result.available, false);
});

test("global AI budget fails closed when the shared key has no TTL", async (t) => {
  isolateEnvironment(t);
  process.env.NODE_ENV = "production";
  process.env.UPSTASH_REDIS_REST_URL = "https://redis.example.test";
  process.env.UPSTASH_REDIS_REST_TOKEN = "test-token";
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        JSON.stringify([{ result: 1 }, { result: 1 }, { result: -1 }]),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
  );

  const result = await consumeGlobalBudget("test-no-expiry", 10);

  assert.equal(result.ok, false);
  assert.equal(result.available, false);
});

test("global AI budget uses the shared store result when Upstash is healthy", async (t) => {
  isolateEnvironment(t);
  process.env.NODE_ENV = "production";
  process.env.UPSTASH_REDIS_REST_URL = "https://redis.example.test";
  process.env.UPSTASH_REDIS_REST_TOKEN = "test-token";
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        JSON.stringify([
          { result: 1 },
          { result: 1 },
          { result: 60_000 },
        ]),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
  );

  const result = await consumeGlobalBudget("test-healthy-store", 10);

  assert.equal(result.ok, true);
  assert.equal(result.remaining, 9);
  assert.notEqual(result.available, false);
});

test("memory fallback is limited to non-production environments", async (t) => {
  isolateEnvironment(t);
  process.env.NODE_ENV = "test";

  const result = await consumeGlobalBudget("test-dev-fallback", 10, 60_000);

  assert.equal(result.ok, true);
  assert.equal(result.available, undefined);
});

test("IP rate limiting fails closed when the shared production store is unavailable", async (t) => {
  isolateEnvironment(t);
  process.env.NODE_ENV = "production";
  process.env.RATE_LIMIT_SALT = "test-rate-limit-salt";

  const result = await rateLimitRequest(
    new Request("https://optimus.test/api/ai-stream", {
      headers: { "cf-ray": "test-ray", "cf-connecting-ip": "203.0.113.10" },
    }),
    "test-ip-limit",
    10,
  );

  assert.equal(result.ok, false);
  assert.equal(result.available, false);
});

test("IP rate limiting fails closed when production pseudonymization salt is missing", async (t) => {
  isolateEnvironment(t);
  process.env.NODE_ENV = "production";

  const result = await rateLimitRequest(
    new Request("https://optimus.test/api/ai-stream", {
      headers: { "cf-ray": "test-ray", "cf-connecting-ip": "203.0.113.11" },
    }),
    "test-ip-missing-salt",
    10,
  );

  assert.equal(result.ok, false);
  assert.equal(result.available, false);
});

test("daily AI budget configuration has a safe default and rejects invalid values", () => {
  assert.equal(readDailyBudgetLimit(undefined), 2_000);
  assert.equal(readDailyBudgetLimit("2500"), 2_500);
  assert.equal(readDailyBudgetLimit(" 100 "), 100);
  for (const invalid of ["", "0", "-1", "1.5", "NaN", "Infinity", "1e6", "  "]) {
    assert.equal(readDailyBudgetLimit(invalid), null, `invalid budget accepted: ${invalid}`);
  }
});

test("daily AI budget parser rejects zero, decimals, scientific notation and non-numeric values", () => {
  assert.equal(readDailyBudgetLimit(undefined), 2_000);
  assert.equal(readDailyBudgetLimit("2500"), 2_500);
  assert.equal(readDailyBudgetLimit(" 100 "), 100);
  for (const invalid of ["", "0", "-1", "1.5", "NaN", "Infinity", "1e6", "  "]) {
    assert.equal(readDailyBudgetLimit(invalid), null, `invalid budget accepted: ${invalid}`);
  }
});
