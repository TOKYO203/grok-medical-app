import assert from "node:assert/strict";
import test from "node:test";
import type {
  ExecutionAdapter,
  ReferenceRunInput,
  ReferenceRunResult,
} from "./orchestrator-reference.ts";
import { createScriptedAdapter, runReferenceTask } from "./orchestrator-reference.ts";
import { createSessionStore } from "./orchestrator-session-state.ts";
import { DEFAULT_AGENTS, DEFAULT_DELEGATION_POLICY, createRegistry } from "./agent-orchestrator-policy.ts";

function tickingClock(start = 1_000): () => number {
  let value = start;
  return () => {
    const current = value;
    value += 1;
    return current;
  };
}

function baseInput(overrides: Partial<ReferenceRunInput> = {}): ReferenceRunInput {
  return {
    missionId: "mission-1",
    taskKind: "typescript_fix",
    priority: "P1",
    risk: "low",
    adapter: createScriptedAdapter([{ status: "success", detail: "ok" }]),
    now: tickingClock(),
    ...overrides,
  };
}

async function run(overrides: Partial<ReferenceRunInput> = {}): Promise<ReferenceRunResult> {
  return runReferenceTask(baseInput(overrides));
}

test("flux nominal : routage, délégation, session complétée et audit", async () => {
  const result = await run();
  assert.equal(result.outcome, "completed");
  assert.equal(result.ok, true);
  assert.equal(result.routing.decision, "route");
  assert.equal(result.routing.agent, "developer");
  assert.equal(result.delegation?.decision, "allow");
  assert.equal(result.sessionStatus, "completed");
  assert.equal(result.attempts, 1);
  assert.equal(result.session?.result?.ok, true);
  assert.equal(result.audit.aggregate.total, 3);
  assert.equal(result.audit.aggregate.byTool.medical_agent_session, 3);
  assert.deepEqual(result.events.map((event) => event.type), [
    "session_created",
    "session_started",
    "session_completed",
  ]);
});

test("une décision de routage n'implique aucun lancement en cas d'escalade", async () => {
  const result = await run({ taskKind: "unknown" });
  assert.equal(result.outcome, "escalated");
  assert.equal(result.session, null);
  assert.equal(result.delegation, null);
  assert.equal(result.events.length, 0);
  assert.equal(result.audit.aggregate.total, 0);
  assert.equal(result.ok, false);
});

test("un risque élevé escalade avant toute session", async () => {
  const result = await run({ risk: "high" });
  assert.equal(result.outcome, "escalated");
  assert.equal(result.sessionStatus, null);
  assert.match(result.reason, /risque élevé/);
});

test("un agent indisponible au routage escalade", async () => {
  const registry = createRegistry(
    DEFAULT_AGENTS.map((agent) =>
      agent.id === "developer" ? { ...agent, availability: "absent" as const } : agent,
    ),
  );
  const result = await run({ registry });
  assert.equal(result.outcome, "escalated");
  assert.equal(result.session, null);
});

test("un refus de délégation ne crée aucune session", async () => {
  const result = await run({ policy: { ...DEFAULT_DELEGATION_POLICY, allowedTargets: [] } });
  assert.equal(result.outcome, "denied");
  assert.equal(result.delegation?.decision, "deny");
  assert.equal(result.session, null);
  assert.equal(result.events.length, 0);
});

test("un doublon de délégation renvoie duplicate sans nouvelle session", async () => {
  const store = createSessionStore({ now: tickingClock() });
  const first = await run({ sessionStore: store, now: tickingClock() });
  assert.equal(first.outcome, "completed");
  const second = await run({ sessionStore: store, now: tickingClock() });
  assert.equal(second.outcome, "duplicate");
  assert.equal(second.ok, false);
  assert.equal(store.list().length, 1);
  assert.equal(second.sessionId, null);
  assert.deepEqual(second.events.map((event) => event.type), ["duplicate_prevented"]);
});

test("échec récupérable puis retry réussi", async () => {
  const adapter = createScriptedAdapter([
    { status: "failed", detail: "transitoire", recoverable: true, code: "NET" },
    { status: "success", detail: "ok après retry" },
  ]);
  const result = await run({ adapter });
  assert.equal(result.outcome, "completed");
  assert.equal(result.attempts, 2);
  assert.equal(result.sessionStatus, "completed");
  assert.ok(result.events.some((event) => event.type === "session_retried"));
});

test("le retry ne crée pas de nouvelle délégation ni de nouvelle session", async () => {
  const store = createSessionStore({ now: tickingClock() });
  const adapter = createScriptedAdapter([
    { status: "failed", detail: "transitoire", recoverable: true },
    { status: "success", detail: "ok" },
  ]);
  const result = await run({ adapter, sessionStore: store, now: tickingClock() });
  assert.equal(result.attempts, 2);
  assert.equal(store.list().length, 1);
  assert.equal(store.list()[0]?.attempts, 2);
});

test("échec fatal : escalade, session échouée, jamais présenté comme résolution", async () => {
  const adapter = createScriptedAdapter([
    { status: "failed", detail: "erreur structurelle", recoverable: false, code: "FATAL" },
  ]);
  const result = await run({ adapter });
  assert.equal(result.outcome, "escalated");
  assert.equal(result.ok, false);
  assert.equal(result.sessionStatus, "failed");
  assert.equal(result.session?.error?.code, "FATAL");
  assert.equal(result.attempts, 1);
});

test("refus de permission : session échouée, escalade, audit BLOCK", async () => {
  const adapter = createScriptedAdapter([{ status: "refused", detail: "outil interdit" }]);
  const result = await run({ adapter });
  assert.equal(result.outcome, "escalated");
  assert.equal(result.sessionStatus, "failed");
  assert.equal(result.session?.error?.code, "REFUSED");
  assert.equal(result.audit.aggregate.refusedOrFailed, 1);
  assert.equal(result.audit.aggregate.byVerdict.BLOCK, 1);
});

test("indisponibilité de l'agent en cours d'exécution : escalade", async () => {
  const adapter = createScriptedAdapter([{ status: "unavailable", detail: "agent hors ligne" }]);
  const result = await run({ adapter });
  assert.equal(result.outcome, "escalated");
  assert.equal(result.session?.error?.code, "UNAVAILABLE");
});

test("délai dépassé puis retry réussi", async () => {
  const adapter = createScriptedAdapter([
    { status: "timed_out", detail: "délai" },
    { status: "success", detail: "ok" },
  ]);
  const result = await run({ adapter });
  assert.equal(result.outcome, "completed");
  assert.equal(result.attempts, 2);
});

test("tentatives épuisées : escalade bornée", async () => {
  const adapter = createScriptedAdapter([
    { status: "failed", detail: "x", recoverable: true },
    { status: "failed", detail: "x", recoverable: true },
    { status: "success", detail: "ne doit pas être atteint" },
  ]);
  const result = await run({ adapter, maxAttempts: 2 });
  assert.equal(result.outcome, "escalated");
  assert.equal(result.attempts, 2);
  assert.match(result.reason, /tentatives épuisées/);
});

test("session stalled : bloquée, jamais comptée comme réussie", async () => {
  const clock = tickingClock();
  const adapter: ExecutionAdapter = {
    async execute() {
      for (let index = 0; index < 120_000; index += 1) clock();
      return { status: "stalled", detail: "aucun heartbeat" };
    },
  };
  const result = await run({ adapter, now: clock, staleAfterMs: 60_000 });
  assert.equal(result.outcome, "escalated");
  assert.equal(result.sessionStatus, "blocked");
  assert.equal(result.session?.error?.code, "STALLED");
  assert.match(result.reason, /bloquée/);
  assert.equal(result.ok, false);
});

test("une session running n'existe qu'après le démarrage par l'adaptateur", async () => {
  const store = createSessionStore({ now: tickingClock() });
  let observed: string | null = null;
  const adapter: ExecutionAdapter = {
    async execute(request) {
      observed = store.get(request.sessionId)?.status ?? null;
      return { status: "success", detail: "ok" };
    },
  };
  const result = await run({ adapter, sessionStore: store, now: tickingClock() });
  assert.equal(observed, "running");
  assert.equal(result.outcome, "completed");
});

test("une délégation acceptée n'est pas une tâche terminée avant l'adaptateur", async () => {
  const store = createSessionStore({ now: tickingClock() });
  let statusAtDelegation: string | null = null;
  const adapter: ExecutionAdapter = {
    async execute(request) {
      statusAtDelegation = store.get(request.sessionId)?.status ?? null;
      return { status: "success", detail: "ok" };
    },
  };
  const result = await run({ adapter, sessionStore: store, now: tickingClock() });
  assert.equal(statusAtDelegation, "running");
  assert.equal(result.delegation?.decision, "allow");
  assert.equal(result.sessionStatus, "completed");
});

test("une session complétée exige une preuve de succès", async () => {
  const adapter = createScriptedAdapter([{ status: "success", detail: "preuve", evidence: "audit-42" }]);
  const result = await run({ adapter });
  assert.equal(result.session?.result?.ok, true);
  assert.equal(result.session?.result?.evidence, "audit-42");
});

test("aucune anomalie statistique sur un flux nominal", async () => {
  const result = await run();
  assert.deepEqual(result.audit.anomalies, []);
  assert.equal(result.audit.aggregate.refusedOrFailed, 0);
});

test("l'audit distingue décisions, tentatives et résultats", async () => {
  const adapter = createScriptedAdapter([
    { status: "failed", detail: "x", recoverable: true },
    { status: "success", detail: "ok" },
  ]);
  const result = await run({ adapter });
  const types = result.events.map((event) => event.type);
  assert.deepEqual(types, [
    "session_created",
    "session_started",
    "session_failed",
    "session_retried",
    "session_started",
    "session_completed",
  ]);
  assert.equal(result.audit.aggregate.total, 6);
});

test("snapshot puis restauration : état de session préservé", async () => {
  const store = createSessionStore({ now: tickingClock() });
  const result = await run({ sessionStore: store, now: tickingClock() });
  assert.equal(result.outcome, "completed");

  const snapshot = store.snapshot();
  const restored = createSessionStore({ now: tickingClock() });
  const outcome = restored.restore(snapshot);
  assert.equal(outcome.ok, true);
  assert.deepEqual(restored.list(), store.list());
  assert.equal(restored.list()[0]?.status, "completed");
});

test("restauration invalide refusée sans altérer le store", async () => {
  const store = createSessionStore({ now: tickingClock() });
  await run({ sessionStore: store, now: tickingClock() });
  const before = store.list();
  const outcome = store.restore({ schemaVersion: 1, savedAt: 1, sessions: [{ nope: true }] });
  assert.equal(outcome.ok, false);
  if (!outcome.ok) assert.equal(outcome.code, "invalid_snapshot");
  assert.deepEqual(store.list(), before);
});

test("déterminisme : deux exécutions identiques produisent le même résultat", async () => {
  const first = await run({ now: tickingClock() });
  const second = await run({ now: tickingClock() });
  assert.deepEqual(first, second);
});

test("horloge injectée : les dates de session suivent l'horloge", async () => {
  const clock = tickingClock(5_000);
  const result = await run({ now: clock });
  assert.ok((result.session?.createdAt ?? 0) >= 5_000);
  assert.ok((result.session?.updatedAt ?? 0) >= (result.session?.createdAt ?? 0));
});

test("un adaptateur sans résultat scripté échoue proprement", async () => {
  const result = await run({ adapter: createScriptedAdapter([]) });
  assert.equal(result.outcome, "escalated");
  assert.equal(result.sessionStatus, "failed");
});

test("une escalade n'est jamais présentée comme un succès", async () => {
  const adapter = createScriptedAdapter([
    { status: "failed", detail: "fatal", recoverable: false },
  ]);
  const result = await run({ adapter });
  assert.equal(result.outcome, "escalated");
  assert.equal(result.ok, false);
  assert.notEqual(result.sessionStatus, "completed");
});

test("même corrélation mais tâche différente : deux sessions distinctes", async () => {
  const store = createSessionStore({ now: tickingClock() });
  const first = await run({ sessionStore: store, now: tickingClock() });
  const second = await run({
    sessionStore: store,
    now: tickingClock(),
    taskKind: "content_review",
    correlationId: first.session?.correlationId,
  });
  assert.equal(first.outcome, "completed");
  assert.equal(second.outcome, "completed");
  assert.notEqual(second.sessionId, first.sessionId);
  assert.equal(store.list().length, 2);
});

test("deux stores distincts restent isolés", async () => {
  const a = createSessionStore({ now: tickingClock() });
  const b = createSessionStore({ now: tickingClock() });
  await run({ sessionStore: a, now: tickingClock() });
  assert.equal(a.list().length, 1);
  assert.equal(b.list().length, 0);
});

test("planRecovery remonte la session stalled au coordinateur", async () => {
  const store = createSessionStore({ now: tickingClock() });
  const clock = tickingClock();
  const adapter: ExecutionAdapter = {
    async execute() {
      for (let index = 0; index < 120_000; index += 1) clock();
      return { status: "stalled" };
    },
  };
  await run({ adapter, now: clock, sessionStore: store, staleAfterMs: 60_000 });
  const actions = store.planRecovery({ now: clock(), staleAfterMs: 60_000 });
  assert.equal(actions.length, 1);
  assert.equal(actions[0]?.action, "escalate");
});

test("flux content : routage vers content et complétion", async () => {
  const result = await run({ taskKind: "medical_content" });
  assert.equal(result.routing.agent, "content");
  assert.equal(result.delegation?.target, "content");
  assert.equal(result.outcome, "completed");
  assert.equal(result.sessionStatus, "completed");
});

test("maxAttempts = 1 : un échec récupérable escalade malgré la récupérabilité", async () => {
  const adapter = createScriptedAdapter([
    { status: "failed", detail: "transitoire", recoverable: true },
  ]);
  const result = await run({ adapter, maxAttempts: 1 });
  assert.equal(result.outcome, "escalated");
  assert.equal(result.attempts, 1);
  assert.match(result.reason, /tentatives épuisées/);
});

test("le retry conserve le même sessionId", async () => {
  const store = createSessionStore({ now: tickingClock() });
  const adapter = createScriptedAdapter([
    { status: "failed", detail: "x", recoverable: true },
    { status: "success", detail: "ok" },
  ]);
  const result = await run({ adapter, sessionStore: store, now: tickingClock() });
  assert.equal(result.sessionId, store.list()[0]?.sessionId);
  assert.equal(store.list()[0]?.attempts, 2);
});

test("l'agrégat audit compte un PASS par événement du flux nominal", async () => {
  const result = await run();
  assert.equal(result.audit.aggregate.byVerdict.PASS, 3);
  assert.equal(result.audit.aggregate.byMission[result.session?.sessionId ?? ""], 3);
});
