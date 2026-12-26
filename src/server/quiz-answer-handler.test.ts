import assert from "node:assert/strict";
import test from "node:test";
import {
  createQuizAnswerPostHandler,
  type QuizAnswerDependencies,
} from "./quiz-answer-handler.ts";

const assets = {
  "deck-test.json": {
    id: "deck-test",
    questions: [
      {
        id: "q1",
        correct: 1,
        explanation: "Explication réservée après réponse.",
        sources: [{ label: "Référence", url: "https://example.org/source" }],
      },
    ],
  },
  "diagnostic-test.json": {
    id: "diagnostic-test",
    steps: [{ id: "step1", correct: 0, explanation: "Explication diagnostique." }],
  },
};

function setup(overrides: Partial<QuizAnswerDependencies> = {}) {
  const calls = { rate: 0, auth: 0, read: 0 };
  const rateLimit = overrides.rateLimitRequest ?? (async () => ({
    ok: true,
    remaining: 119,
    resetAt: Date.now() + 60_000,
  }));
  const authenticate = overrides.authenticate ?? (async () => ({ ok: true as const }));
  const readAssets = overrides.readAllProtectedAssets ?? (async () => assets);
  const dependencies: QuizAnswerDependencies = {
    rateLimitRequest: async (...args) => {
      calls.rate += 1;
      return rateLimit(...args);
    },
    retryAfterSeconds: overrides.retryAfterSeconds ?? (() => 17),
    authenticate: async (...args) => {
      calls.auth += 1;
      return authenticate(...args);
    },
    contentUnavailableResponse:
      overrides.contentUnavailableResponse ??
      (() => new Response(JSON.stringify({ error: "content_protection_unavailable" }), { status: 503 })),
    unauthorizedResponse:
      overrides.unauthorizedResponse ??
      (() => new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 })),
    readAllProtectedAssets: async (...args) => {
      calls.read += 1;
      return readAssets(...args);
    },
  };
  return { handler: createQuizAnswerPostHandler(dependencies), calls };
}

function request(body: unknown, headers: Record<string, string> = {}) {
  return new Request("https://optimus.test/api/quiz/answer", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

test("POST returns the correction only after a valid authenticated choice", async () => {
  const { handler, calls } = setup();
  const response = await handler(
    request({ family: "decks", itemId: "deck-test", questionId: "q1", choice: 1 }),
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(await response.json(), {
    correct: true,
    correctIndex: 1,
    explanation: "Explication réservée après réponse.",
    sources: [{ label: "Référence", url: "https://example.org/source" }],
  });
  assert.deepEqual(calls, { rate: 1, auth: 1, read: 1 });
});

test("POST reports an incorrect choice without changing the answer key", async () => {
  const { handler } = setup();
  const response = await handler(
    request({ family: "decks", itemId: "deck-test", questionId: "q1", choice: 0 }),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    correct: false,
    correctIndex: 1,
    explanation: "Explication réservée après réponse.",
    sources: [{ label: "Référence", url: "https://example.org/source" }],
  });
});

test("diagnostic steps use the same server-side correction contract", async () => {
  const { handler } = setup();
  const response = await handler(
    request({ family: "diagnostics", itemId: "diagnostic-test", questionId: "step1", choice: 0 }),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    correct: true,
    correctIndex: 0,
    explanation: "Explication diagnostique.",
    sources: [],
  });
});

test("missing or invalid token is rejected before protected assets are read", async () => {
  for (const reason of ["missing", "invalid"] as const) {
    const { handler, calls } = setup({
      authenticate: async () => ({ ok: false, reason }),
    });
    const response = await handler(
      request({ family: "decks", itemId: "deck-test", questionId: "q1", choice: 1 }),
    );
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: "unauthorized" });
    assert.deepEqual(calls, { rate: 1, auth: 1, read: 0 });
  }
});

test("missing server secret fails closed with 503 before asset access", async () => {
  const { handler, calls } = setup({
    authenticate: async () => ({ ok: false, reason: "unconfigured" }),
  });
  const response = await handler(
    request({ family: "decks", itemId: "deck-test", questionId: "q1", choice: 1 }),
  );
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "content_protection_unavailable" });
  assert.deepEqual(calls, { rate: 1, auth: 1, read: 0 });
});

test("rate limit rejects before authentication and protected asset access", async () => {
  const { handler, calls } = setup({
    rateLimitRequest: async () => ({
      ok: false,
      remaining: 0,
      resetAt: Date.now() + 17_000,
    }),
  });
  const response = await handler(
    request({ family: "decks", itemId: "deck-test", questionId: "q1", choice: 1 }),
  );
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("retry-after"), "17");
  assert.deepEqual(await response.json(), { error: "rate_limited" });
  assert.deepEqual(calls, { rate: 1, auth: 0, read: 0 });
});

test("malformed bodies, unsupported families and invalid choices are rejected", async () => {
  const invalidBodies = [
    "{invalid-json",
    { family: "pathologies", itemId: "deck-test", questionId: "q1", choice: 1 },
    { family: "decks", itemId: "../secret", questionId: "q1", choice: 1 },
    { family: "decks", itemId: "deck-test", questionId: "q1", choice: 1.5 },
    { family: "decks", itemId: "deck-test", questionId: "q1", choice: 16 },
  ];
  for (const body of invalidBodies) {
    const { handler, calls } = setup();
    const response = await handler(request(body));
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: "bad_request" });
    assert.equal(calls.read, 0);
  }
});

test("oversized request bodies are rejected", async () => {
  const { handler } = setup();
  const response = await handler(
    request("{}", { "content-length": "5000" }),
  );
  assert.equal(response.status, 413);
  assert.deepEqual(await response.json(), { error: "bad_request" });
});

test("oversized UTF-8 request bodies are rejected by streamed byte count without content-length", async () => {
  const { handler, calls } = setup();
  // 2,500 code points but 5,000 UTF-8 bytes: raw string length alone would miss this.
  const response = await handler(request("é".repeat(2_500)));
  assert.equal(response.status, 413);
  assert.deepEqual(await response.json(), { error: "bad_request" });
  assert.equal(calls.read, 0);
});

test("invalid UTF-8 request bodies are rejected as malformed JSON", async () => {
  const { handler, calls } = setup();
  const invalidUtf8 = new Request("https://optimus.test/api/quiz/answer", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: new Uint8Array([0xff, 0xfe]),
  });
  const response = await handler(invalidUtf8);
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "bad_request" });
  assert.equal(calls.read, 0);
});

test("unknown item or question returns 404 without exposing another asset", async () => {
  const { handler } = setup();
  const missingItem = await handler(
    request({ family: "decks", itemId: "not-found", questionId: "q1", choice: 1 }),
  );
  assert.equal(missingItem.status, 404);
  assert.deepEqual(await missingItem.json(), { error: "not_found" });

  const missingQuestion = await handler(
    request({ family: "decks", itemId: "deck-test", questionId: "not-found", choice: 1 }),
  );
  assert.equal(missingQuestion.status, 404);
  assert.deepEqual(await missingQuestion.json(), { error: "not_found" });
});
