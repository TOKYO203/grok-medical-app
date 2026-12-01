import assert from "node:assert/strict";
import test from "node:test";
import type { PmEvidence, PmRisk, PmTask } from "./pm-backlog.ts";
import {
  PmGraphError,
  PmTransitionError,
  PmValidationError,
  buildWorkPlan,
  computePriority,
  createTask,
  findCycles,
  isExecutable,
  priorityScore,
  sortByPriority,
  topologicalOrder,
  transitionTask,
  validateBacklog,
  validateTask,
} from "./pm-backlog.ts";

const DONE_EVIDENCE: PmEvidence = { kind: "command", reference: "node --test src/lib/pm-backlog.test.ts", at: 2_000 };

function task(id: string, overrides: Partial<Parameters<typeof createTask>[0]> = {}): PmTask {
  return createTask({ id, title: `Tâche ${id}`, value: 3, effort: 3, createdAt: 1_000, ...overrides });
}

function markDone(input: PmTask): PmTask {
  let current = input;
  current = transitionTask(current, "ready", [current]);
  current = transitionTask(current, "in_progress", [current]);
  current = transitionTask(current, "review", [current]);
  return transitionTask(current, "done", [current], { evidence: DONE_EVIDENCE, at: 3_000 });
}

test("createTask applique les valeurs par défaut et calcule la priorité", () => {
  const created = task("a");
  assert.equal(created.status, "backlog");
  assert.equal(created.description, "");
  assert.equal(created.category, "general");
  assert.equal(created.evidence, null);
  assert.equal(created.critical, false);
  assert.equal(created.priority, "P1"); // 3×2 − 3 = 3 → P1
  assert.equal(createTask({ id: "b", title: "B", value: 5, effort: 1 }).priority, "P0");
});

test("les champs invalides sont refusés", () => {
  assert.throws(() => task(""), PmValidationError);
  assert.throws(() => createTask({ id: "a b", title: "T", value: 3, effort: 3 }), /ID_INVALID/);
  assert.throws(() => createTask({ id: "a", title: "  ", value: 3, effort: 3 }), /TITLE_INVALID/);
  assert.throws(() => createTask({ id: "a", title: "T", value: 0, effort: 3 }), /VALUE_RANGE/);
  assert.throws(() => createTask({ id: "a", title: "T", value: 6, effort: 3 }), /VALUE_RANGE/);
  assert.throws(() => createTask({ id: "a", title: "T", value: 3, effort: 0 }), /EFFORT_RANGE/);
  assert.throws(() => createTask({ id: "a", title: "T", value: 3, effort: 14 }), /EFFORT_RANGE/);
  assert.throws(() => createTask({ id: "a", title: "T", value: 3, effort: 3, urgency: 3 }), /URGENCY_RANGE/);
  assert.throws(
    () => createTask({ id: "a", title: "T", value: 3, effort: 3, risk: "critical" as PmRisk }),
    /RISK_INVALID/,
  );
});

test("le score de priorité est documenté et déterministe", () => {
  assert.equal(priorityScore({ value: 5, effort: 1, risk: "low", urgency: 1 }), 11);
  assert.equal(computePriority({ value: 5, effort: 1, risk: "low", urgency: 1, critical: false }), "P0");
  assert.equal(computePriority({ value: 4, effort: 3, risk: "medium", urgency: 0, critical: false }), "P1");
  assert.equal(computePriority({ value: 3, effort: 5, risk: "low", urgency: 0, critical: false }), "P2");
  assert.equal(computePriority({ value: 2, effort: 8, risk: "low", urgency: 0, critical: false }), "P3");
});

test("critical force P0 malgré un score faible", () => {
  assert.equal(computePriority({ value: 1, effort: 13, risk: "high", urgency: 0, critical: true }), "P0");
  assert.equal(task("x", { value: 1, effort: 13, risk: "high", critical: true }).priority, "P0");
});

test("à priorité égale, le score puis l'ancienneté départagent", () => {
  const older = task("older", { value: 2, effort: 3, createdAt: 1_000 }); // score 1, P2
  const newer = task("newer", { value: 3, effort: 5, createdAt: 2_000 }); // score 1, P2
  const higher = task("higher", { value: 4, effort: 3, createdAt: 3_000 }); // score 5, P1
  assert.deepEqual(
    sortByPriority([newer, higher, older]).map((entry) => entry.id),
    ["higher", "older", "newer"],
  );
});

test("une dépendance terminée rend la tâche exécutable", () => {
  const dep = markDone(task("dep"));
  const child = task("child", { dependsOn: ["dep"] });
  assert.equal(isExecutable(dep, [dep, child]), false); // done n'est pas exécutable
  assert.equal(isExecutable(child, [dep, child]), true);
});

test("une dépendance non terminée bloque la tâche", () => {
  const dep = task("dep");
  const child = task("child", { dependsOn: ["dep"] });
  assert.equal(isExecutable(child, [dep, child]), false);
  const plan = buildWorkPlan([dep, child]);
  assert.deepEqual(plan.blocked.map((entry) => entry.task.id), ["child"]);
  assert.deepEqual(plan.blocked[0]?.missing, ["dep"]);
  assert.deepEqual(plan.executable.map((entry) => entry.id), ["dep"]);
});

test("une dépendance inexistante est signalée", () => {
  const orphan = task("orphan", { dependsOn: ["ghost"] });
  const report = validateBacklog([orphan]);
  assert.deepEqual(report.missingDependencies, [{ taskId: "orphan", dependencyId: "ghost" }]);
  assert.equal(report.ok, false);
  const plan = buildWorkPlan([orphan]);
  assert.equal(plan.ok, false);
  assert.deepEqual(plan.unresolvedDependencies, [{ taskId: "orphan", dependencyId: "ghost" }]);
  assert.deepEqual(plan.executable, []);
});

test("un cycle de dépendances est détecté", () => {
  const a = task("a", { dependsOn: ["b"] });
  const b = task("b", { dependsOn: ["a"] });
  const report = validateBacklog([a, b]);
  assert.equal(report.cycles.length, 1);
  assert.equal(report.ok, false);
  assert.equal(findCycles([a, b]).length, 1);
  assert.throws(() => topologicalOrder([a, b]), PmGraphError);
});

test("l'ordre topologique place les dépendances avant leurs dépendants", () => {
  const a = task("a", { value: 2, effort: 3 }); // P2
  const b = task("b", { value: 5, effort: 1, dependsOn: ["a"] }); // P0
  const c = task("c", { value: 4, effort: 3 }); // P1
  const order = topologicalOrder([b, a, c]);
  assert.ok(order.indexOf("a") < order.indexOf("b"));
  assert.equal(order.indexOf("c"), 0); // priorité avant la paire a→b
});

test("les transitions valides sont appliquées sans muter l'original", () => {
  const initial = task("flow");
  const ready = transitionTask(initial, "ready", [initial]);
  const running = transitionTask(ready, "in_progress", [ready]);
  const review = transitionTask(running, "review", [running]);
  const done = transitionTask(review, "done", [review], { evidence: DONE_EVIDENCE, at: 5_000 });

  assert.equal(initial.status, "backlog");
  assert.equal(ready.status, "ready");
  assert.equal(running.status, "in_progress");
  assert.equal(review.status, "review");
  assert.equal(done.status, "done");
  assert.deepEqual(done.evidence, DONE_EVIDENCE);
  assert.equal(done.updatedAt, 5_000);
});

test("une transition interdite est refusée", () => {
  const initial = task("skip");
  assert.throws(() => transitionTask(initial, "done", [initial], { evidence: DONE_EVIDENCE }), PmTransitionError);
  assert.throws(() => transitionTask(initial, "review", [initial]), /transition interdite/);
});

test("done sans preuve est refusé", () => {
  // Construit proprement la chaîne jusqu'à `review`.
  let current = task("n2");
  current = transitionTask(current, "ready", [current]);
  current = transitionTask(current, "in_progress", [current]);
  current = transitionTask(current, "review", [current]);
  assert.throws(() => transitionTask(current, "done", [current]), /preuve invalide/);
  assert.throws(
    () => transitionTask(current, "done", [current], { evidence: { kind: "test", reference: " ", at: 1 } }),
    /preuve invalide/,
  );
  assert.equal(current.status, "review");
});

test("done est refusé si une dépendance n'est pas terminée", () => {
  const dep = task("dep");
  const child = task("child", { dependsOn: ["dep"] });
  // `ready` exige déjà des dépendances terminées.
  assert.throws(() => transitionTask(child, "ready", [dep, child]), /dépendances non terminées/);
  // Même construit manuellement en `review`, `done` reste bloqué.
  const review = { ...child, status: "review" as const };
  assert.throws(
    () => transitionTask(review, "done", [dep, review], { evidence: DONE_EVIDENCE }),
    /dépendances non terminées/,
  );
});

test("les identifiants dupliqués sont refusés par validateBacklog", () => {
  const a = task("dup");
  const b = { ...task("dup"), title: "autre" };
  const report = validateBacklog([a, b]);
  assert.deepEqual(report.duplicates, ["dup"]);
  assert.equal(report.ok, false);
});

test("buildWorkPlan fournit ordre, exécutables, blocages et prochaines actions", () => {
  const dep = markDone(task("dep"));
  const child = task("child", { dependsOn: ["dep"], value: 5, effort: 1 }); // P0 exécutable
  const simple = task("simple", { value: 4, effort: 3 }); // P1 exécutable
  const waiting = task("waiting", { dependsOn: ["child"], value: 5, effort: 1 });
  const plan = buildWorkPlan([waiting, child, simple, dep]);

  assert.equal(plan.ok, true);
  assert.deepEqual(plan.executable.map((entry) => entry.id).sort(), ["child", "simple"]);
  assert.deepEqual(plan.executable[0]?.id, "child"); // P0 avant P1
  assert.deepEqual(plan.blocked.map((entry) => entry.task.id), ["waiting"]);
  assert.deepEqual(plan.nextActions.map((entry) => entry.id), ["child", "simple"]);
  const orderedIds = plan.ordered.map((entry) => entry.id);
  assert.ok(orderedIds.indexOf("dep") < orderedIds.indexOf("child"));
  assert.ok(orderedIds.indexOf("child") < orderedIds.indexOf("waiting"));
});

test("une tâche annulée ou terminée n'est jamais exécutable", () => {
  const cancelled = transitionTask(task("c"), "cancelled", []);
  const done = markDone(task("d"));
  assert.equal(isExecutable(cancelled, [cancelled]), false);
  assert.equal(isExecutable(done, [done]), false);
  const plan = buildWorkPlan([cancelled, done]);
  assert.deepEqual(plan.executable, []);
  assert.deepEqual(plan.blocked, []);
  assert.deepEqual(plan.nextActions, []);
});

test("validateTask accepte une tâche cohérente et signale les champs multiples", () => {
  assert.deepEqual(validateTask(task("ok")), []);
  const broken: PmTask = { ...task("broken"), value: 9, effort: 0, urgency: 7 };
  const codes = validateTask(broken).map((issue) => issue.code);
  assert.ok(codes.includes("VALUE_RANGE"));
  assert.ok(codes.includes("EFFORT_RANGE"));
  assert.ok(codes.includes("URGENCY_RANGE"));
});

test("un backlog vide produit un plan vide valide", () => {
  const plan = buildWorkPlan([]);
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.ordered, []);
  assert.deepEqual(plan.executable, []);
  assert.deepEqual(plan.nextActions, []);
});
