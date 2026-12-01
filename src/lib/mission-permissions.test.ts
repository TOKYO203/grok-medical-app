import assert from "node:assert/strict";
import test from "node:test";
import type { MissionTask } from "./mission-types.ts";
import { DEV_POLICY, FORBIDDEN_TOOLS, checkPermission, type PermissionPolicy } from "./mission-permissions.ts";

function makeTask(overrides: Partial<MissionTask> = {}): MissionTask {
  return {
    id: "t1",
    title: "tâche",
    kind: "implement",
    priority: "P1",
    risk: "low",
    dependsOn: [],
    successCriteria: ["x"],
    allowedTools: ["edit", "medical_dev_run"],
    ...overrides,
  };
}

const POLICY: PermissionPolicy = { allowedTools: ["edit", "medical_dev_run"], allowedCommands: ["typecheck"] };

test("un outil autorisé par la politique et la tâche passe", () => {
  assert.deepEqual(checkPermission({ task: makeTask(), tool: "edit" }, POLICY), { allowed: true });
});

test("le shell reste interdit même si la politique le liste", () => {
  assert.ok(FORBIDDEN_TOOLS.includes("bash"));
  const policy: PermissionPolicy = { allowedTools: ["bash"], allowedCommands: [] };
  const decision = checkPermission({ task: makeTask({ allowedTools: ["bash"] }), tool: "bash" }, policy);
  assert.equal(decision.allowed, false);
});

test("un outil absent de la politique est refusé", () => {
  const decision = checkPermission({ task: makeTask({ allowedTools: ["write"] }), tool: "write" }, POLICY);
  assert.equal(decision.allowed, false);
});

test("un outil non autorisé pour la tâche est refusé", () => {
  const decision = checkPermission({ task: makeTask({ allowedTools: [] }), tool: "edit" }, POLICY);
  assert.equal(decision.allowed, false);
});

test("une commande arbitraire est refusée, seule typecheck passe", () => {
  const refused = checkPermission({ task: makeTask(), tool: "medical_dev_run", command: "npm test" }, POLICY);
  assert.equal(refused.allowed, false);
  const allowed = checkPermission({ task: makeTask(), tool: "medical_dev_run", command: "typecheck" }, POLICY);
  assert.equal(allowed.allowed, true);
});

test("la politique Dev de référence n'expose ni shell ni commande de test", () => {
  assert.equal(DEV_POLICY.allowedTools.includes("bash"), false);
  assert.deepEqual(DEV_POLICY.allowedCommands, ["typecheck"]);
});
