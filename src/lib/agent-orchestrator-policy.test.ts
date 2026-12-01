import assert from "node:assert/strict";
import test from "node:test";
import type { AgentDescriptor, AgentId, DelegationState } from "./agent-orchestrator-policy.ts";
import {
  DEFAULT_AGENTS,
  DEFAULT_DELEGATION_POLICY,
  EMPTY_DELEGATION_STATE,
  PolicyConfigError,
  checkMissionCompletion,
  childEvent,
  createRegistry,
  defaultRegistry,
  evaluateDelegation,
  makeCorrelationId,
  planRecovery,
  routeTask,
  stalledChildren,
  summarizeChildren,
  toAuditRecord,
  validatePolicy,
} from "./agent-orchestrator-policy.ts";

function registryWith(replacements: Partial<Record<AgentId, Partial<AgentDescriptor>>>) {
  return createRegistry(
    DEFAULT_AGENTS.map((agent) => {
      const override = replacements[agent.id];
      return override === undefined ? agent : { ...agent, ...override };
    }),
  );
}

function state(overrides: Partial<DelegationState> = {}): DelegationState {
  return { ...EMPTY_DELEGATION_STATE, ...overrides };
}

test("route une correction TypeScript vers developer", () => {
  const decision = routeTask({ taskKind: "typescript_fix", priority: "P1", risk: "low" });
  assert.equal(decision.decision, "route");
  assert.equal(decision.agent, "developer");
});

test("route la rédaction d'une fiche vers content", () => {
  assert.equal(routeTask({ taskKind: "medical_content", priority: "P1", risk: "medium" }).agent, "content");
});

test("route la vérification d'une fiche vers qa", () => {
  assert.equal(routeTask({ taskKind: "content_review", priority: "P0", risk: "medium" }).agent, "qa");
});

test("ne route pas vers un agent seulement configuré (project_manager)", () => {
  const decision = routeTask({ taskKind: "planning", priority: "P2", risk: "low" });
  assert.equal(decision.decision, "escalate");
  assert.equal(decision.agent, null);
  assert.match(decision.reason, /déclaré/);
});

test("ne route pas vers un agent absent (security)", () => {
  assert.equal(routeTask({ taskKind: "security_audit", priority: "P1", risk: "medium" }).decision, "escalate");
});

test("un type de tâche inconnu escalade", () => {
  assert.equal(routeTask({ taskKind: "unknown", priority: "P3", risk: "low" }).decision, "escalate");
});

test("un agent indisponible ne reçoit pas de tâche", () => {
  const registry = registryWith({ developer: { availability: "absent" } });
  const decision = routeTask({ taskKind: "typescript_fix", priority: "P1", risk: "low" }, registry);
  assert.equal(decision.decision, "escalate");
});

test("une capacité manquante escalade", () => {
  const registry = registryWith({ developer: { capabilities: ["code.edit"] } });
  const decision = routeTask({ taskKind: "typescript_fix", priority: "P1", risk: "low" }, registry);
  assert.equal(decision.decision, "escalate");
  assert.match(decision.reason, /capacité/);
});

test("un risque élevé escalade au lieu de router", () => {
  assert.equal(routeTask({ taskKind: "typescript_fix", priority: "P0", risk: "high" }).decision, "escalate");
});

test("des dépendances non satisfaites bloquent le routage", () => {
  const decision = routeTask({
    taskKind: "typescript_fix",
    priority: "P1",
    risk: "low",
    dependenciesReady: false,
  });
  assert.equal(decision.decision, "escalate");
  assert.match(decision.reason, /dépendances/);
});

test("une ambiguïté stricte escalade", () => {
  const registry = registryWith({
    developer: { trust: "medium" },
    qa: { accepts: ["typescript_fix"], capabilities: ["code.edit", "typecheck"], trust: "medium" },
  });
  const decision = routeTask({ taskKind: "typescript_fix", priority: "P1", risk: "low" }, registry);
  assert.equal(decision.decision, "escalate");
  assert.match(decision.reason, /ambiguïté/);
});

test("une délégation hub -> content valide est autorisée", () => {
  const decision = evaluateDelegation({
    from: "hub",
    to: "content",
    taskKind: "medical_content",
  });
  assert.equal(decision.decision, "allow");
  assert.equal(decision.depth, 1);
  assert.equal(decision.remainingBudget.global, 3);
  assert.deepEqual(decision.permissionsVerified, [
    "source:hub",
    "target:content",
    "capacités:content.write,medical.review.prepare",
  ]);
});

test("une cible inconnue est refusée", () => {
  const decision = evaluateDelegation({
    from: "hub",
    to: "ghost" as AgentId,
    taskKind: "medical_content",
  });
  assert.equal(decision.decision, "deny");
  assert.match(decision.reason, /cible inconnue/);
});

test("une cible non exécutable escalade", () => {
  const decision = evaluateDelegation({ from: "hub", to: "security", taskKind: "security_audit" });
  assert.equal(decision.decision, "escalate");
  assert.match(decision.reason, /non exécutable/);
});

test("une permission de délégation manquante est refusée", () => {
  const registry = registryWith({ hub: { canDelegateTo: ["content"] } });
  const decision = evaluateDelegation(
    { from: "hub", to: "qa", taskKind: "content_review" },
    DEFAULT_DELEGATION_POLICY,
    registry,
  );
  assert.equal(decision.decision, "deny");
  assert.match(decision.reason, /permission/);
});

test("une capacité cible manquante est refusée", () => {
  const decision = evaluateDelegation({
    from: "hub",
    to: "content",
    taskKind: "medical_content",
    requiredCapabilities: ["security.audit"],
  });
  assert.equal(decision.decision, "deny");
  assert.match(decision.reason, /capacités/);
});

test("le budget d'enfants est borné", () => {
  const decision = evaluateDelegation(
    { from: "hub", to: "content", taskKind: "medical_content" },
    DEFAULT_DELEGATION_POLICY,
    defaultRegistry(),
    state({ childrenByParent: { hub: 3 } }),
  );
  assert.equal(decision.decision, "deny");
  assert.match(decision.reason, /enfants/);
  assert.ok(decision.events.some((event) => event.type === "budget_exceeded"));
});

test("la profondeur maximale est respectée", () => {
  const atLimit = evaluateDelegation(
    { from: "hub", to: "content", taskKind: "medical_content" },
    DEFAULT_DELEGATION_POLICY,
    defaultRegistry(),
    state({ depth: 1 }),
  );
  assert.equal(atLimit.decision, "allow");

  const beyond = evaluateDelegation(
    { from: "hub", to: "content", taskKind: "medical_content" },
    DEFAULT_DELEGATION_POLICY,
    defaultRegistry(),
    state({ depth: 2 }),
  );
  assert.equal(beyond.decision, "deny");
  assert.match(beyond.reason, /profondeur/);
});

test("le budget global et le budget mission sont distincts", () => {
  const global = evaluateDelegation(
    { from: "hub", to: "content", taskKind: "medical_content" },
    DEFAULT_DELEGATION_POLICY,
    defaultRegistry(),
    state({ activeAgents: 4 }),
  );
  assert.equal(global.decision, "deny");
  assert.match(global.reason, /budget global/);

  const mission = evaluateDelegation(
    { from: "hub", to: "content", taskKind: "medical_content" },
    DEFAULT_DELEGATION_POLICY,
    defaultRegistry(),
    state({ missionAgents: 4 }),
  );
  assert.equal(mission.decision, "deny");
  assert.match(mission.reason, /budget de la mission/);
});

test("le budget exact reste autorisé", () => {
  const decision = evaluateDelegation(
    { from: "hub", to: "content", taskKind: "medical_content" },
    DEFAULT_DELEGATION_POLICY,
    defaultRegistry(),
    state({ activeAgents: 3, missionAgents: 3 }),
  );
  assert.equal(decision.decision, "allow");
  assert.equal(decision.remainingBudget.global, 0);
});

test("une délégation récursive est refusée par défaut", () => {
  const registry = registryWith({ content: { canDelegateTo: ["qa"], maxDepth: 2, maxChildren: 2 } });
  const decision = evaluateDelegation(
    { from: "content", to: "qa", taskKind: "content_review" },
    DEFAULT_DELEGATION_POLICY,
    registry,
    state({ depth: 1, chain: ["hub"] }),
  );
  assert.equal(decision.decision, "deny");
  assert.match(decision.reason, /récursive/);
});

test("un cycle de délégation est détecté", () => {
  const registry = registryWith({ content: { canDelegateTo: ["qa"], maxDepth: 2, maxChildren: 2 } });
  const decision = evaluateDelegation(
    { from: "content", to: "qa", taskKind: "content_review" },
    DEFAULT_DELEGATION_POLICY,
    registry,
    state({ depth: 1, chain: ["hub", "qa"] }),
  );
  assert.equal(decision.decision, "deny");
  assert.match(decision.reason, /cycle/);
  assert.ok(decision.events.some((event) => event.type === "cycle_detected"));
});

test("une délégation déjà en attente n'est pas dupliquée", () => {
  const decision = evaluateDelegation(
    { from: "hub", to: "content", taskKind: "medical_content", correlationId: "c1" },
    DEFAULT_DELEGATION_POLICY,
    defaultRegistry(),
    state({
      pending: [{ from: "hub", to: "content", taskKind: "medical_content", correlationId: "c1" }],
    }),
  );
  assert.equal(decision.decision, "deny");
  assert.match(decision.reason, /déjà en attente/);
});

test("seul le coordinateur délègue au premier niveau", () => {
  const decision = evaluateDelegation({ from: "developer", to: "content", taskKind: "medical_content" });
  assert.equal(decision.decision, "deny");
  assert.match(decision.reason, /seul hub/);
});

test("une politique invalide est refusée (fail-closed)", () => {
  const invalid = { ...DEFAULT_DELEGATION_POLICY, maxDepth: 0 };
  assert.ok(validatePolicy(invalid).length > 0);
  const decision = evaluateDelegation(
    { from: "hub", to: "content", taskKind: "medical_content" },
    invalid,
  );
  assert.equal(decision.decision, "deny");
  assert.match(decision.reason, /politique invalide/);
});

test("un registre vide refuse toute délégation", () => {
  const decision = evaluateDelegation(
    { from: "hub", to: "content", taskKind: "medical_content" },
    DEFAULT_DELEGATION_POLICY,
    createRegistry([]),
  );
  assert.equal(decision.decision, "deny");
});

test("un registre avec identifiant dupliqué est invalide", () => {
  const duplicated = [...DEFAULT_AGENTS, DEFAULT_AGENTS[0]];
  assert.throws(() => createRegistry(duplicated), PolicyConfigError);
});

test("la corrélation est déterministe et respecte l'identifiant fourni", () => {
  const base = { from: "hub" as const, to: "content" as const, taskKind: "medical_content" as const };
  const first = makeCorrelationId(base);
  const second = makeCorrelationId(base);
  assert.equal(first, second);
  assert.match(first, /^corr-hub-content-/);
  assert.equal(makeCorrelationId({ ...base, correlationId: "  c42  " }), "c42");
});

test("une décision autorisée produit des événements d'audit exploitables", () => {
  const decision = evaluateDelegation(
    { from: "hub", to: "content", taskKind: "medical_content", correlationId: "c9" },
    DEFAULT_DELEGATION_POLICY,
    defaultRegistry(),
    state(),
    { at: 1_000 },
  );
  assert.deepEqual(decision.events.map((event) => event.type), [
    "delegation_requested",
    "delegation_allowed",
  ]);
  assert.equal(decision.events[0]?.correlationId, "c9");
  const record = toAuditRecord(decision.events[1] ?? decision.events[0]!);
  assert.equal(record.tool, "medical_agent_orchestrator");
  assert.equal(record.verdict, "PASS");
  assert.equal(record.sessionId, "c9");
});

test("une délégation refusée produit un événement denied d'erreur", () => {
  const decision = evaluateDelegation({ from: "hub", to: "ghost" as AgentId, taskKind: "medical_content" });
  assert.equal(decision.events.at(-1)?.type, "delegation_denied");
  assert.equal(decision.events.at(-1)?.severity, "error");
});

test("des évaluations identiques sont déterministes", () => {
  const request = { from: "hub" as const, to: "content" as const, taskKind: "medical_content" as const };
  assert.deepEqual(
    evaluateDelegation(request, DEFAULT_DELEGATION_POLICY, defaultRegistry(), state(), { at: 5 }),
    evaluateDelegation(request, DEFAULT_DELEGATION_POLICY, defaultRegistry(), state(), { at: 5 }),
  );
});

test("un enfant requis en échec empêche de terminer la mission", () => {
  const check = checkMissionCompletion([
    {
      childId: "c1",
      parent: "hub",
      agent: "content",
      taskKind: "medical_content",
      status: "failed",
      required: true,
      correlationId: "x",
      updatedAt: 1,
    },
    {
      childId: "c2",
      parent: "hub",
      agent: "qa",
      taskKind: "content_review",
      status: "done",
      required: true,
      correlationId: "y",
      updatedAt: 2,
    },
  ]);
  assert.equal(check.canComplete, false);
  assert.deepEqual(check.failedRequired, ["c1"]);
});

test("un enfant requis encore en cours bloque la clôture", () => {
  const check = checkMissionCompletion([
    {
      childId: "c1",
      parent: "hub",
      agent: "content",
      taskKind: "medical_content",
      status: "running",
      required: true,
      correlationId: "x",
      updatedAt: 1,
    },
  ]);
  assert.equal(check.canComplete, false);
  assert.deepEqual(check.runningRequired, ["c1"]);
});

test("un échec non requis n'empêche pas la clôture", () => {
  const check = checkMissionCompletion([
    {
      childId: "c1",
      parent: "hub",
      agent: "content",
      taskKind: "medical_content",
      status: "failed",
      required: false,
      correlationId: "x",
      updatedAt: 1,
    },
  ]);
  assert.equal(check.canComplete, true);
});

test("les enfants bloqués et les compteurs sont exposés", () => {
  const children = [
    {
      childId: "a",
      parent: "hub" as const,
      agent: "content" as const,
      taskKind: "medical_content" as const,
      status: "running" as const,
      required: true,
      correlationId: "1",
      updatedAt: 0,
    },
    {
      childId: "b",
      parent: "hub" as const,
      agent: "qa" as const,
      taskKind: "content_review" as const,
      status: "done" as const,
      required: true,
      correlationId: "2",
      updatedAt: 0,
    },
  ];
  assert.deepEqual(summarizeChildren(children), { running: 1, done: 1, failed: 0, blocked: 0 });
  assert.deepEqual(stalledChildren(children, { now: 10_000, staleAfterMs: 5_000 }).map((child) => child.childId), ["a"]);
  assert.equal(stalledChildren(children, { now: 1_000, staleAfterMs: 5_000 }).length, 0);
});

test("un enfant terminé produit un événement child_completed, un échec child_failed", () => {
  const base = {
    childId: "c1",
    parent: "hub" as const,
    agent: "content" as const,
    taskKind: "medical_content" as const,
    required: true,
    correlationId: "x",
    updatedAt: 1,
  };
  assert.equal(childEvent({ ...base, status: "done" }, 5).type, "child_completed");
  const failed = childEvent({ ...base, status: "failed" }, 5);
  assert.equal(failed.type, "child_failed");
  assert.equal(failed.severity, "error");
});

test("la stratégie de reprise est explicite et bornée aux enfants requis", () => {
  const base = {
    parent: "hub" as const,
    agent: "content" as const,
    taskKind: "medical_content" as const,
    required: true,
    correlationId: "x",
    updatedAt: 1,
  };
  const actions = planRecovery([
    { ...base, childId: "failed", status: "failed" },
    { ...base, childId: "blocked", status: "blocked" },
    { ...base, childId: "running", status: "running" },
    { ...base, childId: "optional", status: "failed", required: false },
    { ...base, childId: "done", status: "done" },
  ]);
  assert.deepEqual(actions.map((action) => [action.childId, action.action]), [
    ["failed", "retry"],
    ["blocked", "escalate"],
    ["running", "wait"],
  ]);
});
