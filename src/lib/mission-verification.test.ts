import assert from "node:assert/strict";
import test from "node:test";
import type { VerificationRecord } from "./mission-types.ts";
import { detectRegressions, latestCounts, verificationSummary } from "./mission-verification.ts";

function record(taskId: string, outcome: VerificationRecord["outcome"], at: number): VerificationRecord {
  return { taskId, tool: "medical_dev_run", command: "typecheck", outcome, detail: "", at };
}

test("le résumé cumulé compte l'historique complet", () => {
  const records = [record("t1", "refused", 1), record("t1", "passed", 2), record("t2", "failed", 3)];
  assert.deepEqual(verificationSummary(records), { passed: 1, failed: 1, refused: 1, not_verified: 0 });
});

test("le dernier résultat par tâche fait foi", () => {
  const records = [record("t1", "refused", 1), record("t1", "passed", 2), record("t2", "failed", 3)];
  assert.deepEqual(latestCounts(records), { passed: 1, failed: 1, refused: 0, not_verified: 0 });
});

test("un succès devenu échec est détecté comme régression", () => {
  const previous = [record("t1", "passed", 1)];
  const current = [record("t1", "failed", 2)];
  assert.deepEqual(detectRegressions(previous, current), [{ taskId: "t1", from: "passed", to: "failed" }]);
});

test("un succès maintenu n'est pas une régression", () => {
  const previous = [record("t1", "passed", 1)];
  const current = [record("t1", "passed", 2)];
  assert.deepEqual(detectRegressions(previous, current), []);
});
