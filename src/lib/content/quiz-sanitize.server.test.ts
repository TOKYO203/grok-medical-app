import assert from "node:assert/strict";
import test from "node:test";
import { sanitizeDeckAsset, sanitizeDiagnosticAsset, sanitizeQuizAsset } from "./quiz-sanitize.server.ts";

test("deck projection removes answer keys and explanations from every question", () => {
  const source = {
    id: "deck-test",
    title: "Fixture",
    questions: [
      { id: "q1", prompt: "Question 1", options: ["A", "B"], correct: 1, explanation: "Private explanation" },
      { id: "q2", prompt: "Question 2", correct: 0, explanation: "Another explanation", difficulty: "easy" },
    ],
  };
  const projected = sanitizeDeckAsset(source) as typeof source;
  assert.equal(projected.id, source.id);
  assert.equal(projected.title, source.title);
  assert.deepEqual(projected.questions[0], { id: "q1", prompt: "Question 1", options: ["A", "B"] });
  assert.deepEqual(projected.questions[1], { id: "q2", prompt: "Question 2", difficulty: "easy" });
  assert.equal("correct" in projected.questions[0], false);
  assert.equal("explanation" in projected.questions[0], false);
  // Sanitization must not mutate the server-side source used for correction.
  assert.equal(source.questions[0].correct, 1);
  assert.equal(source.questions[0].explanation, "Private explanation");
});

test("diagnostic projection removes answer keys and explanations from every step", () => {
  const source = {
    id: "diagnostic-test",
    steps: [
      { id: "step-1", prompt: "Step 1", options: ["A", "B"], correct: 0, explanation: "Private" },
      { id: "step-2", prompt: "Step 2", correct: 1, explanation: "Private 2", hint: "Public hint" },
    ],
  };
  const projected = sanitizeDiagnosticAsset(source) as typeof source;
  assert.deepEqual(projected.steps[0], { id: "step-1", prompt: "Step 1", options: ["A", "B"] });
  assert.deepEqual(projected.steps[1], { id: "step-2", prompt: "Step 2", hint: "Public hint" });
  assert.equal(source.steps[0].correct, 0);
  assert.equal(source.steps[0].explanation, "Private");
});

test("family dispatcher selects the corresponding sanitizer", () => {
  const deck = { questions: [{ id: "q", correct: 1, explanation: "secret" }] };
  const diagnostic = { steps: [{ id: "s", correct: 1, explanation: "secret" }] };
  assert.deepEqual(sanitizeQuizAsset("decks", deck), { questions: [{ id: "q" }] });
  assert.deepEqual(sanitizeQuizAsset("diagnostics", diagnostic), { steps: [{ id: "s" }] });
});

test("malformed or non-QCM assets are returned unchanged without throwing", () => {
  for (const value of [null, undefined, "text", 42, [], {}, { questions: "not-an-array" }]) {
    assert.doesNotThrow(() => sanitizeDeckAsset(value));
    assert.deepEqual(sanitizeDeckAsset(value), value);
  }
  assert.deepEqual(sanitizeDiagnosticAsset({ steps: null }), { steps: null });
});
