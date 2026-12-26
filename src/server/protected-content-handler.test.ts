import assert from "node:assert/strict";
import test from "node:test";
import { sanitizeQuizAsset } from "../lib/content/quiz-sanitize.server.ts";
import { authenticate, contentUnavailableResponse, jsonResponse, unauthorizedResponse } from "./content-guard.ts";
import { signContentToken } from "./jwt.ts";
import {
  createProtectedContentGetHandler,
  type ProtectedContentDependencies,
  type ProtectedContentFamily,
} from "./protected-content-handler.ts";

const SECRET = "content-guard-test-secret-at-least-32-characters";
const originalSecret = process.env.LICENSE_JWT_SECRET;
const FAMILIES = new Set<ProtectedContentFamily>([
  "pathologies",
  "signes",
  "decks",
  "cases",
  "diagnostics",
  "demarches",
  "examen-clinique",
]);

const fixtureAssets = {
  "deck-test.json": {
    id: "deck-test",
    questions: [
      {
        id: "q1",
        prompt: "Question protégée",
        options: ["A", "B"],
        correct: 1,
        explanation: "Explication privée",
      },
    ],
  },
};

function setup(overrides: Partial<ProtectedContentDependencies> = {}) {
  const calls = { auth: 0, readOne: 0, readAll: 0, signesCatalog: 0 };
  const readAll: ProtectedContentDependencies["readAllProtectedAssets"] =
    overrides.readAllProtectedAssets ?? (async (_family) => fixtureAssets);
  const readOne: ProtectedContentDependencies["readProtectedAsset"] =
    overrides.readProtectedAsset ??
    (async (_family, _file) => ({ id: "fixture", title: "Contenu protégé" }));
  const auth: ProtectedContentDependencies["authenticate"] = overrides.authenticate ?? authenticate;
  const buildCatalog: ProtectedContentDependencies["buildSignesCatalog"] =
    overrides.buildSignesCatalog ?? (async () => ({
      schemaVersion: 1,
      items: [{ id: "signe-fixture" }],
    }));
  const dependencies: ProtectedContentDependencies = {
    isProtectedFamily: overrides.isProtectedFamily ?? ((value) => FAMILIES.has(value as ProtectedContentFamily)),
    readAllProtectedAssets: async (...args) => {
      calls.readAll += 1;
      return readAll(...args);
    },
    readProtectedAsset: async (...args) => {
      calls.readOne += 1;
      return readOne(...args);
    },
    authenticate: async (...args) => {
      calls.auth += 1;
      return auth(...args);
    },
    contentUnavailableResponse: overrides.contentUnavailableResponse ?? contentUnavailableResponse,
    unauthorizedResponse: overrides.unauthorizedResponse ?? unauthorizedResponse,
    jsonResponse: overrides.jsonResponse ?? jsonResponse,
    sanitizeQuizAsset: overrides.sanitizeQuizAsset ?? sanitizeQuizAsset,
    buildSignesCatalog: async (...args) => {
      calls.signesCatalog += 1;
      return buildCatalog(...args);
    },
  };
  return { handler: createProtectedContentGetHandler(dependencies), calls };
}

function getRequest(headers: Record<string, string> = {}) {
  return new Request("https://optimus.test/content/pathologies/fixture.json", { headers });
}

async function withSecret<T>(secret: string | undefined, run: () => Promise<T>): Promise<T> {
  if (secret === undefined) delete process.env.LICENSE_JWT_SECRET;
  else process.env.LICENSE_JWT_SECRET = secret;
  try {
    return await run();
  } finally {
    if (originalSecret === undefined) delete process.env.LICENSE_JWT_SECRET;
    else process.env.LICENSE_JWT_SECRET = originalSecret;
  }
}

test("direct GET without a token returns 401 before reading a private asset", async () => {
  await withSecret(SECRET, async () => {
    const { handler, calls } = setup();
    const response = await handler(getRequest(), "pathologies", "fixture.json");
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: "unauthorized" });
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("vary"), "Authorization, Cookie");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.deepEqual(calls, { auth: 1, readOne: 0, readAll: 0, signesCatalog: 0 });
  });
});

test("invalid and expired bearer tokens return the same 401 without reading assets", async () => {
  await withSecret(SECRET, async () => {
    const invalid = setup();
    const invalidResponse = await invalid.handler(
      getRequest({ authorization: "Bearer not-a-jwt" }),
      "pathologies",
      "fixture.json",
    );
    assert.equal(invalidResponse.status, 401);
    assert.deepEqual(await invalidResponse.json(), { error: "unauthorized" });
    assert.equal(invalid.calls.readOne, 0);

    const expiredToken = await signContentToken("expired-license", Date.now() - 2 * 60 * 60 * 1000);
    assert.ok(expiredToken);
    const expired = setup();
    const expiredResponse = await expired.handler(
      getRequest({ authorization: `Bearer ${expiredToken.token}` }),
      "pathologies",
      "fixture.json",
    );
    assert.equal(expiredResponse.status, 401);
    assert.deepEqual(await expiredResponse.json(), { error: "unauthorized" });
    assert.equal(expired.calls.readOne, 0);
  });
});

test("missing server secret fails closed with 503 before reading private assets", async () => {
  await withSecret(undefined, async () => {
    const { handler, calls } = setup();
    const response = await handler(getRequest(), "pathologies", "fixture.json");
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "content_protection_unavailable" });
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(calls.readOne, 0);
    assert.equal(calls.readAll, 0);
  });
});

test("valid bearer token returns a private response with the expected cache headers", async () => {
  await withSecret(SECRET, async () => {
    const signed = await signContentToken("fixture-license");
    assert.ok(signed);
    const { handler, calls } = setup();
    const response = await handler(
      getRequest({ authorization: `Bearer ${signed.token}` }),
      "pathologies",
      "fixture.json",
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, max-age=60");
    assert.equal(response.headers.get("vary"), "Authorization, Cookie");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.deepEqual(await response.json(), { id: "fixture", title: "Contenu protégé" });
    assert.deepEqual(calls, { auth: 1, readOne: 1, readAll: 0, signesCatalog: 0 });
  });
});

test("valid HttpOnly-session cookie can authorize a direct content request", async () => {
  await withSecret(SECRET, async () => {
    const signed = await signContentToken("fixture-license");
    assert.ok(signed);
    const { handler } = setup();
    const response = await handler(
      getRequest({ cookie: `optimus_session=${encodeURIComponent(signed.token)}; Path=/; HttpOnly` }),
      "pathologies",
      "fixture.json",
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, max-age=60");
  });
});

test("unknown family and invalid filename are rejected before authentication", async () => {
  const unknown = setup();
  const unknownResponse = await unknown.handler(getRequest(), "unknown-family", "fixture.json");
  assert.equal(unknownResponse.status, 404);
  assert.equal(unknown.calls.auth, 0);
  assert.equal(unknown.calls.readOne, 0);

  const traversal = setup();
  const traversalResponse = await traversal.handler(getRequest(), "pathologies", "../secret.json");
  assert.equal(traversalResponse.status, 404);
  assert.equal(traversal.calls.auth, 0);
  assert.equal(traversal.calls.readOne, 0);
});

test("missing protected asset returns 404 only after successful authentication", async () => {
  await withSecret(SECRET, async () => {
    const { handler, calls } = setup({ readProtectedAsset: async () => undefined });
    const signed = await signContentToken("fixture-license");
    assert.ok(signed);
    const response = await handler(
      getRequest({ authorization: `Bearer ${signed.token}` }),
      "pathologies",
      "absent.json",
    );
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: "not_found" });
    assert.deepEqual(calls, { auth: 1, readOne: 1, readAll: 0, signesCatalog: 0 });
  });
});

test("grouped deck catalog is authenticated, private and strips answer keys", async () => {
  await withSecret(SECRET, async () => {
    const signed = await signContentToken("fixture-license");
    assert.ok(signed);
    const { handler, calls } = setup();
    const response = await handler(
      getRequest({ authorization: `Bearer ${signed.token}` }),
      "decks",
      "_catalog.json",
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, max-age=60");
    const body = (await response.json()) as {
      schemaVersion: number;
      items: { questions: Record<string, unknown>[] }[];
    };
    assert.equal(body.schemaVersion, 1);
    const firstQuestion = body.items[0]?.questions[0];
    assert.ok(firstQuestion);
    assert.deepEqual(firstQuestion, {
      id: "q1",
      prompt: "Question protégée",
      options: ["A", "B"],
    });
    assert.equal("correct" in firstQuestion, false);
    assert.equal("explanation" in firstQuestion, false);
    assert.deepEqual(calls, { auth: 1, readOne: 0, readAll: 1, signesCatalog: 0 });
  });
});

test("grouped signes catalog uses the protected private cache contract", async () => {
  await withSecret(SECRET, async () => {
    const signed = await signContentToken("fixture-license");
    assert.ok(signed);
    const { handler, calls } = setup();
    const response = await handler(
      getRequest({ authorization: `Bearer ${signed.token}` }),
      "signes",
      "_catalog.json",
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, max-age=60");
    assert.equal(response.headers.get("vary"), "Authorization, Cookie");
    assert.deepEqual(await response.json(), {
      schemaVersion: 1,
      items: [{ id: "signe-fixture" }],
    });
    assert.deepEqual(calls, { auth: 1, readOne: 0, readAll: 0, signesCatalog: 1 });
  });
});
