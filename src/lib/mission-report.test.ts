import assert from "node:assert/strict";
import test from "node:test";
import type { Mission } from "./mission-types.ts";
import { buildReport, renderReportMarkdown } from "./mission-report.ts";

function makeMission(overrides: Partial<Mission> = {}): Mission {
  const base: Mission = {
    id: "m1",
    objective: "corriger le typecheck",
    constraints: [],
    plan: {
      missionId: "m1",
      objective: "corriger le typecheck",
      constraints: [],
      risk: "medium",
      criteria: ["critère"],
      tasks: [
        { id: "t1", title: "analyse", kind: "analyze", priority: "P1", risk: "medium", dependsOn: [], successCriteria: ["x"], allowedTools: ["read"] },
        { id: "t2", title: "vérifier", kind: "verify", priority: "P0", risk: "medium", dependsOn: ["t1"], successCriteria: ["y"], allowedTools: ["medical_dev_run"] },
      ],
      order: ["t1", "t2"],
    },
    status: "blocked",
    tasks: {
      t1: { status: "done", attempts: 1, lastError: null, startedAt: 1, finishedAt: 2 },
      t2: { status: "blocked", attempts: 1, lastError: "sandbox partielle", startedAt: 3, finishedAt: null },
    },
    verification: [
      { taskId: "t1", tool: "read", command: null, outcome: "passed", detail: "lu", at: 2 },
      { taskId: "t2", tool: "medical_dev_run", command: "typecheck", outcome: "refused", detail: "sandbox partielle", at: 4 },
    ],
    filesChanged: ["src/lib/a.ts"],
    events: [],
    version: 1,
    lease: null,
    cancelReason: null,
    createdAt: 1,
    updatedAt: 4,
  };
  return { ...base, ...overrides };
}

test("le rapport distingue succès, refus et tâches non terminées", () => {
  const report = buildReport(makeMission());
  assert.equal(report.status, "blocked");
  assert.equal(report.tasks.total, 2);
  assert.deepEqual(report.tasks.unfinished, ["t2"]);
  assert.equal(report.verifications.passed, 1);
  assert.equal(report.verifications.refused, 1);
  assert.equal(report.unverified, false);
  assert.equal(report.honestSuccess, false);
  assert.deepEqual(report.errors, [{ taskId: "t2", message: "sandbox partielle" }]);
  assert.match(report.residualRisks.join(" "), /refusée/);
  assert.match(report.residualRisks.join(" "), /non terminée/);
});

test("le rapport ne prétend jamais qu'une mission non vérifiée est réussie", () => {
  const report = buildReport(
    makeMission({
      verification: [
        { taskId: "t1", tool: "read", command: null, outcome: "not_verified", detail: "aucun vérificateur", at: 2 },
      ],
    }),
  );
  assert.equal(report.verifications.passed, 0);
  assert.equal(report.unverified, true);
  assert.equal(report.honestSuccess, false);
});

test("une mission completed avec une tâche non vérifiée n'est pas un succès honnête", () => {
  const report = buildReport(
    makeMission({
      status: "completed",
      tasks: {
        t1: { status: "done", attempts: 1, lastError: null, startedAt: 1, finishedAt: 2 },
        t2: { status: "done", attempts: 1, lastError: null, startedAt: 3, finishedAt: 4 },
      },
      verification: [
        { taskId: "t1", tool: "read", command: null, outcome: "passed", detail: "lu", at: 2 },
        { taskId: "t2", tool: "read", command: null, outcome: "not_verified", detail: "aucun vérificateur", at: 4 },
      ],
    }),
  );
  assert.equal(report.unverified, true);
  assert.equal(report.honestSuccess, false);
});

test("le rapport markdown cite la commande réellement demandée", () => {
  const markdown = renderReportMarkdown(buildReport(makeMission()));
  assert.match(markdown, /# Mission m1/);
  assert.match(markdown, /medical_dev_run typecheck/);
  assert.match(markdown, /refused/);
  assert.match(markdown, /Succès vérifié : non/);
});
