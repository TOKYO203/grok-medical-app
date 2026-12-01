import assert from "node:assert/strict";
import test from "node:test";
import { classifyFailure, retryDecision } from "./mission-retry.ts";

test("un succès n'est jamais réessayé", () => {
  const decision = retryDecision({ outcome: "passed", attempts: 1, maxAttempts: 3 });
  assert.equal(decision.retry, false);
});

test("un refus de permission n'est jamais réessayé et exige un humain", () => {
  const decision = retryDecision({ outcome: "refused", attempts: 1, maxAttempts: 3 });
  assert.equal(decision.retry, false);
  if (!decision.retry) assert.equal(decision.requiresHuman, true);
});

test("une absence de vérification n'est pas rejouée", () => {
  const decision = retryDecision({ outcome: "not_verified", attempts: 1, maxAttempts: 3 });
  assert.equal(decision.retry, false);
});

test("les tentatives sont bornées", () => {
  const decision = retryDecision({ outcome: "failed", attempts: 2, maxAttempts: 2, error: "timeout" });
  assert.equal(decision.retry, false);
  if (!decision.retry) assert.equal(decision.requiresHuman, false);
});

test("une erreur transitoire est réessayée sous la limite", () => {
  const decision = retryDecision({ outcome: "failed", attempts: 1, maxAttempts: 3, error: "ETIMEDOUT" });
  assert.equal(decision.retry, true);
});

test("une erreur de permission est fatale", () => {
  const decision = retryDecision({ outcome: "failed", attempts: 1, maxAttempts: 3, error: "EACCES permission denied" });
  assert.equal(decision.retry, false);
});

test("un échec de vérification déclenche une correction bornée", () => {
  const decision = retryDecision({ outcome: "failed", attempts: 1, maxAttempts: 2, error: "echec de verification: 3 erreurs" });
  assert.equal(decision.retry, true);
});

test("classifyFailure distingue transitoire, permission et vérification", () => {
  assert.equal(classifyFailure("ETIMEDOUT"), "transient");
  assert.equal(classifyFailure("EACCES permission denied"), "permission");
  assert.equal(classifyFailure("echec de verification: attendu 2"), "verification");
  assert.equal(classifyFailure("boom"), "fatal");
});
