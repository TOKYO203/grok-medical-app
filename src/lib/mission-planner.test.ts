import assert from "node:assert/strict";
import test from "node:test";
import type { MissionTask } from "./mission-types.ts";
import {
  MissionPlanError,
  classifyRisk,
  decomposeObjective,
  planMission,
  topologicalOrder,
  validatePlan,
} from "./mission-planner.ts";

const TOOLS = ["read", "edit"];

test("l'objectif est découpé sur les séparateurs explicites", () => {
  assert.deepEqual(decomposeObjective("corriger le typecheck et ajouter les tests"), [
    "corriger le typecheck",
    "ajouter les tests",
  ]);
  assert.deepEqual(decomposeObjective("étape A; étape B puis étape C"), ["étape A", "étape B", "étape C"]);
});

test("un objectif vide est refusé", () => {
  assert.throws(() => decomposeObjective("   "), MissionPlanError);
  assert.throws(() => planMission({ objective: "" }), MissionPlanError);
});

test("le risque est déduit des mots-clés", () => {
  assert.equal(classifyRisk("corriger le paiement"), "high");
  assert.equal(classifyRisk("corriger le typecheck"), "medium");
  assert.equal(classifyRisk("renommer une variable"), "low");
});

test("le plan contient analyse, implémentations, vérification et documentation", () => {
  const plan = planMission(
    { objective: "ajouter la route API et corriger le typecheck", allowedTools: TOOLS },
    { idFactory: () => "m-test" },
  );
  assert.equal(plan.missionId, "m-test");
  const kinds = plan.tasks.map((task) => task.kind);
  assert.deepEqual(kinds, ["analyze", "implement", "implement", "verify", "document"]);

  const verify = plan.tasks.find((task) => task.kind === "verify");
  assert.ok(verify !== undefined);
  assert.equal(verify.dependsOn.length, 2);
  assert.equal(plan.tasks[0]?.dependsOn.length, 0);
  assert.equal(plan.order[0], "t1");
  assert.equal(plan.order[plan.order.length - 1], "t5");
});

test("validatePlan refuse un ordre incohérent", () => {
  const plan = planMission({ objective: "renommer une variable", allowedTools: TOOLS });
  plan.order = plan.order.slice().reverse();
  assert.throws(() => validatePlan(plan), MissionPlanError);
});

test("topologicalOrder refuse une dépendance inconnue", () => {
  const tasks: MissionTask[] = [
    {
      id: "a",
      title: "a",
      kind: "implement",
      priority: "P1",
      risk: "low",
      dependsOn: ["inconnue"],
      successCriteria: ["x"],
      allowedTools: [],
    },
  ];
  assert.throws(() => topologicalOrder(tasks), /dépendance inconnue/);
});

test("topologicalOrder refuse un cycle", () => {
  const tasks: MissionTask[] = [
    { id: "a", title: "a", kind: "implement", priority: "P1", risk: "low", dependsOn: ["b"], successCriteria: ["x"], allowedTools: [] },
    { id: "b", title: "b", kind: "implement", priority: "P1", risk: "low", dependsOn: ["a"], successCriteria: ["x"], allowedTools: [] },
  ];
  assert.throws(() => topologicalOrder(tasks), /cycle/);
});

test("le plan exige des critères de réussite", () => {
  const plan = planMission({ objective: "renommer une variable", allowedTools: TOOLS });
  plan.tasks[0] = { ...plan.tasks[0], successCriteria: [] };
  assert.throws(() => validatePlan(plan), /critères de réussite manquants/);
});
