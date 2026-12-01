import assert from "node:assert/strict";
import test from "node:test";
import type { CreateSessionInput, SessionStore } from "./orchestrator-session-state.ts";
import {
  SessionSnapshotError,
  assessSession,
  createSessionStore,
  delegationKey,
  heartbeatAge,
  parseSessionSnapshot,
  serializeSnapshot,
  toChildTask,
  toSessionAuditRecord,
  transitionSession,
  validateSession,
  validateSnapshot,
} from "./orchestrator-session-state.ts";

function ensure<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  if (!result.ok) throw new Error("opération refusée");
  return result as unknown as Extract<T, { ok: true }>;
}

function memoryStore(start = 1_000) {
  let value = start;
  const store = createSessionStore({ now: () => value });
  return {
    store,
    now: () => value,
    advance: (ms: number) => {
      value += ms;
    },
    set: (next: number) => {
      value = next;
    },
  };
}

function makeSession(store: SessionStore, overrides: Partial<CreateSessionInput> = {}) {
  const result = store.create({
    missionId: "mission-1",
    parent: "hub",
    agent: "content",
    taskKind: "medical_content",
    createdAt: 1_000,
    ...overrides,
  });
  return ensure(result).session;
}

function startRunning(store: SessionStore, sessionId: string) {
  ensure(store.transition(sessionId, "queued", { at: 1_010 }));
  ensure(store.transition(sessionId, "running", { at: 1_011 }));
}

test("création : valeurs par défaut et identifiants dérivés", () => {
  const { store } = memoryStore();
  const session = makeSession(store);
  assert.equal(session.status, "created");
  assert.equal(session.attempts, 0);
  assert.equal(session.maxAttempts, 3);
  assert.equal(session.required, true);
  assert.equal(session.lastHeartbeatAt, null);
  assert.equal(session.endedAt, null);
  assert.match(session.sessionId, /^sess-/);
  assert.match(session.correlationId, /^corr-hub-content-/);
  const created = store.create({
    missionId: "mission-1",
    parent: "hub",
    agent: "qa",
    taskKind: "content_review",
    sessionId: "s2",
    correlationId: "c2",
  });
  assert.equal(ensure(created).session.correlationId, "c2");
});

test("création : champs invalides refusés", () => {
  const { store } = memoryStore();
  const invalid = [
    store.create({ missionId: "", parent: "hub", agent: "content", taskKind: "medical_content" }),
    store.create({ missionId: "m", parent: "hub", agent: "content", taskKind: "medical_content", maxAttempts: 0 }),
    store.create({ missionId: "m", parent: "hub", agent: "content", taskKind: "medical_content", createdAt: -1 }),
  ];
  for (const result of invalid) {
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.code, "invalid");
  }
});

test("transitions valides created → queued → running → completed", () => {
  const { store } = memoryStore();
  const session = makeSession(store);
  const queued = ensure(store.transition(session.sessionId, "queued", { at: 1_010 }));
  assert.equal(queued.session.status, "queued");
  const running = ensure(store.transition(session.sessionId, "running", { at: 1_011 }));
  assert.equal(running.session.status, "running");
  assert.equal(running.session.attempts, 1);
  assert.deepEqual(running.events.map((event) => event.type), ["session_started"]);
  const done = ensure(
    store.transition(session.sessionId, "completed", {
      at: 1_020,
      result: { ok: true, summary: "fiche validée", evidence: "audit-1" },
    }),
  );
  assert.equal(done.session.status, "completed");
  assert.equal(done.session.endedAt, 1_020);
  assert.deepEqual(done.events.map((event) => event.type), ["session_completed"]);
});

test("completed → running est interdit", () => {
  const { store } = memoryStore();
  const session = makeSession(store);
  startRunning(store, session.sessionId);
  ensure(store.transition(session.sessionId, "completed", { at: 1_020, result: { ok: true, summary: "ok", evidence: null } }));
  const result = store.transition(session.sessionId, "running", { at: 1_030 });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.code, "invalid_transition");
});

test("cancelled → completed est interdit", () => {
  const { store } = memoryStore();
  const session = makeSession(store);
  ensure(store.transition(session.sessionId, "cancelled", { at: 1_010 }));
  const result = store.transition(session.sessionId, "completed", {
    at: 1_020,
    result: { ok: true, summary: "ok", evidence: null },
  });
  assert.equal(result.ok, false);
});

test("failed → completed est interdit (nouvelle tentative obligatoire)", () => {
  const { store } = memoryStore();
  const session = makeSession(store);
  startRunning(store, session.sessionId);
  ensure(store.transition(session.sessionId, "failed", { at: 1_020 }));
  const result = store.transition(session.sessionId, "completed", {
    at: 1_030,
    result: { ok: true, summary: "ok", evidence: null },
  });
  assert.equal(result.ok, false);
});

test("une session requise ne se termine pas sans résultat valide", () => {
  const { store } = memoryStore();
  const session = makeSession(store);
  startRunning(store, session.sessionId);
  const missing = store.transition(session.sessionId, "completed", { at: 1_020 });
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.code, "invalid_result");
  const empty = store.transition(session.sessionId, "completed", {
    at: 1_020,
    result: { ok: true, summary: "  ", evidence: null },
  });
  assert.equal(empty.ok, false);
  const negative = store.transition(session.sessionId, "completed", {
    at: 1_020,
    result: { ok: false, summary: "échec", evidence: null },
  });
  assert.equal(negative.ok, false);
});

test("une session optionnelle peut se terminer sans résultat", () => {
  const { store } = memoryStore();
  const session = makeSession(store, { required: false });
  startRunning(store, session.sessionId);
  const done = ensure(store.transition(session.sessionId, "completed", { at: 1_020 }));
  assert.equal(done.session.status, "completed");
  assert.equal(done.session.result, null);
});

test("échec : erreur enregistrée et événement émis", () => {
  const { store } = memoryStore();
  const session = makeSession(store);
  startRunning(store, session.sessionId);
  const failed = ensure(
    store.transition(session.sessionId, "failed", {
      at: 1_020,
      error: { code: "NETWORK", message: "timeout réseau", recoverable: true },
    }),
  );
  assert.equal(failed.session.status, "failed");
  assert.equal(failed.session.error?.recoverable, true);
  assert.equal(failed.session.endedAt, 1_020);
  assert.deepEqual(failed.events.map((event) => event.type), ["session_failed"]);
});

test("annulation : événement et état terminal", () => {
  const { store } = memoryStore();
  const session = makeSession(store);
  const cancelled = ensure(store.transition(session.sessionId, "cancelled", { at: 1_010 }));
  assert.equal(cancelled.session.status, "cancelled");
  assert.deepEqual(cancelled.events.map((event) => event.type), ["session_cancelled"]);
});

test("timeout : erreur par défaut récupérable", () => {
  const { store } = memoryStore();
  const session = makeSession(store);
  startRunning(store, session.sessionId);
  const timedOut = ensure(store.transition(session.sessionId, "timed_out", { at: 1_030 }));
  assert.equal(timedOut.session.error?.code, "TIMEOUT");
  assert.equal(timedOut.session.error?.recoverable, true);
  assert.deepEqual(timedOut.events.map((event) => event.type), ["session_timed_out"]);
});

test("blocage : session bloquée sans être échouée", () => {
  const { store } = memoryStore();
  const session = makeSession(store);
  startRunning(store, session.sessionId);
  const blocked = ensure(store.transition(session.sessionId, "blocked", { at: 1_020 }));
  assert.equal(blocked.session.status, "blocked");
  assert.equal(blocked.session.error, null);
  assert.deepEqual(blocked.events.map((event) => event.type), ["session_blocked"]);
});

test("heartbeat valide met à jour l'horodatage et l'âge", () => {
  const harness = memoryStore();
  const session = makeSession(harness.store);
  startRunning(harness.store, session.sessionId);
  harness.set(1_050);
  const beat = ensure(harness.store.heartbeat(session.sessionId, 1_040));
  assert.equal(beat.session.lastHeartbeatAt, 1_040);
  assert.equal(beat.ageMs, 10);
  assert.deepEqual(beat.events.map((event) => event.type), ["heartbeat_received"]);
  assert.equal(heartbeatAge(beat.session, 1_050), 10);
});

test("heartbeat refusé sur une session inactive", () => {
  const { store } = memoryStore();
  const session = makeSession(store);
  const result = store.heartbeat(session.sessionId, 1_005);
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.code, "inactive");
});

test("heartbeat avec horodatage invalide", () => {
  const harness = memoryStore();
  const session = makeSession(harness.store);
  startRunning(harness.store, session.sessionId);
  const invalid = harness.store.heartbeat(session.sessionId, Number.NaN);
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.equal(invalid.code, "invalid_timestamp");
});

test("heartbeat dans le futur ou non monotone refusé", () => {
  const harness = memoryStore();
  const session = makeSession(harness.store);
  startRunning(harness.store, session.sessionId);
  harness.set(1_100);
  const future = harness.store.heartbeat(session.sessionId, 1_101);
  assert.equal(future.ok, false);
  if (!future.ok) assert.equal(future.code, "future_timestamp");
  ensure(harness.store.heartbeat(session.sessionId, 1_050));
  const backwards = harness.store.heartbeat(session.sessionId, 1_040);
  assert.equal(backwards.ok, false);
  if (!backwards.ok) assert.equal(backwards.code, "backwards");
});

test("santé : active puis stalled, jamais failed automatiquement", () => {
  const harness = memoryStore();
  const session = makeSession(harness.store);
  startRunning(harness.store, session.sessionId);
  const running = harness.store.get(session.sessionId);
  assert.ok(running !== null);
  harness.set(1_012);
  assert.equal(assessSession(running, { now: 1_012, staleAfterMs: 5_000 }).health, "active");
  const stale = assessSession(running, { now: 20_000, staleAfterMs: 5_000 });
  assert.equal(stale.health, "stalled");
  assert.equal(stale.stalled, true);
  assert.equal(stale.requiresAttention, true);
  const stored = harness.store.get(session.sessionId);
  assert.ok(stored !== null);
  assert.equal(stored.status, "running"); // l'inactivité ne change pas le statut
});

test("anti-doublon : même sessionId refusé", () => {
  const { store } = memoryStore();
  makeSession(store, { sessionId: "same", correlationId: "c1" });
  const duplicate = store.create({
    missionId: "mission-1",
    parent: "hub",
    agent: "content",
    taskKind: "medical_content",
    sessionId: "same",
    correlationId: "c1",
  });
  assert.equal(duplicate.ok, false);
  if (!duplicate.ok) {
    assert.equal(duplicate.code, "duplicate");
    assert.deepEqual(duplicate.events.map((event) => event.type), ["duplicate_prevented"]);
  }
});

test("anti-doublon : même délégation refusée même avec un autre agent", () => {
  const { store } = memoryStore();
  makeSession(store, { correlationId: "c1", taskKind: "medical_content" });
  const duplicate = store.create({
    missionId: "mission-2",
    parent: "hub",
    agent: "qa",
    taskKind: "medical_content",
    correlationId: "c1",
    sessionId: "other-id",
  });
  assert.equal(duplicate.ok, false);
  if (!duplicate.ok) {
    assert.equal(duplicate.code, "duplicate");
    assert.match(duplicate.reason, /délégation déjà enregistrée/);
  }
});

test("même corrélation mais tâche différente : autorisé", () => {
  const { store } = memoryStore();
  makeSession(store, { correlationId: "c1", taskKind: "medical_content" });
  const other = store.create({
    missionId: "mission-1",
    parent: "hub",
    agent: "qa",
    taskKind: "content_review",
    correlationId: "c1",
  });
  assert.equal(other.ok, true);
  if (other.ok) assert.equal(delegationKey(other.session), "c1|content_review");
});

test("reprise idempotente : failed récupérable → queued sans consommer de tentative", () => {
  const harness = memoryStore();
  const session = makeSession(harness.store);
  startRunning(harness.store, session.sessionId);
  ensure(
    harness.store.transition(session.sessionId, "failed", {
      at: 1_020,
      error: { code: "NET", message: "transitoire", recoverable: true },
    }),
  );
  const retried = ensure(harness.store.retry(session.sessionId));
  assert.equal(retried.session.status, "queued");
  assert.equal(retried.session.attempts, 1);
  assert.equal(retried.session.endedAt, null);
  assert.deepEqual(retried.events.map((event) => event.type), ["session_retried"]);
});

test("reprise refusée après épuisement des tentatives", () => {
  const { store } = memoryStore();
  const session = makeSession(store, { maxAttempts: 1 });
  startRunning(store, session.sessionId);
  ensure(store.transition(session.sessionId, "failed", { at: 1_020 }));
  const retried = store.retry(session.sessionId);
  assert.equal(retried.ok, false);
  if (!retried.ok) assert.equal(retried.code, "max_attempts");
});

test("reprise refusée après annulation ou complétion", () => {
  const { store } = memoryStore();
  const cancelled = makeSession(store, { correlationId: "c-cancel" });
  ensure(store.transition(cancelled.sessionId, "cancelled", { at: 1_010 }));
  const cancelRetry = store.retry(cancelled.sessionId);
  assert.equal(cancelRetry.ok, false);
  if (!cancelRetry.ok) assert.equal(cancelRetry.code, "cancelled");

  const completed = makeSession(store, { correlationId: "c-done" });
  startRunning(store, completed.sessionId);
  ensure(store.transition(completed.sessionId, "completed", {
    at: 1_020,
    result: { ok: true, summary: "ok", evidence: null },
  }));
  const doneRetry = store.retry(completed.sessionId);
  assert.equal(doneRetry.ok, false);
  if (!doneRetry.ok) assert.equal(doneRetry.code, "completed");
});

test("reprise refusée sur erreur non récupérable", () => {
  const { store } = memoryStore();
  const session = makeSession(store);
  startRunning(store, session.sessionId);
  ensure(store.transition(session.sessionId, "failed", {
    at: 1_020,
    error: { code: "BAD", message: "fatale", recoverable: false },
  }));
  const retried = store.retry(session.sessionId);
  assert.equal(retried.ok, false);
  if (!retried.ok) assert.equal(retried.code, "non_recoverable");
});

test("répéter une transition terminée est refusé", () => {
  const { store } = memoryStore();
  const session = makeSession(store);
  startRunning(store, session.sessionId);
  ensure(store.transition(session.sessionId, "completed", {
    at: 1_020,
    result: { ok: true, summary: "ok", evidence: null },
  }));
  const again = store.transition(session.sessionId, "completed", {
    at: 1_030,
    result: { ok: true, summary: "ok", evidence: null },
  });
  assert.equal(again.ok, false);
});

test("store isolé : deux instances ne partagent rien", () => {
  const a = memoryStore();
  const b = memoryStore();
  makeSession(a.store, { sessionId: "s1", correlationId: "c1" });
  assert.equal(b.store.list().length, 0);
  assert.equal(b.store.get("s1"), null);
});

test("lecture par identifiant et filtrage", () => {
  const { store } = memoryStore();
  const first = makeSession(store, { sessionId: "s1", correlationId: "c1", missionId: "m1" });
  makeSession(store, { sessionId: "s2", correlationId: "c2", missionId: "m2", agent: "qa", taskKind: "content_review" });
  assert.equal(store.get("s1")?.sessionId, first.sessionId);
  assert.equal(store.get("missing"), null);
  assert.equal(store.list({ missionId: "m1" }).length, 1);
  assert.equal(store.list({ agent: "qa" }).length, 1);
  assert.equal(store.list({ status: "created" }).length, 2);
  assert.equal(store.list({ correlationId: "c2" }).length, 1);
});

test("mise à jour limitée aux champs autorisés", () => {
  const { store } = memoryStore();
  const session = makeSession(store);
  const updated = store.update(session.sessionId, { taskTitle: "Nouvelle tâche", required: false });
  assert.ok(updated !== null);
  assert.equal(updated.taskTitle, "Nouvelle tâche");
  assert.equal(updated.required, false);
  assert.equal(store.update(session.sessionId, { taskTitle: "   " }), null);
  assert.equal(store.update("missing", { taskTitle: "x" }), null);

  ensure(store.transition(session.sessionId, "cancelled", { at: 1_010 }));
  assert.equal(store.update(session.sessionId, { taskTitle: "x" }), null);
});

test("suppression : refusée pour une session active, autorisée pour une session terminale", () => {
  const { store } = memoryStore();
  const active = makeSession(store, { sessionId: "active" });
  assert.equal(store.remove(active.sessionId), false);
  ensure(store.transition(active.sessionId, "cancelled", { at: 1_010 }));
  assert.equal(store.remove(active.sessionId), true);
  assert.equal(store.get(active.sessionId), null);
});

test("snapshot et restauration fidèles", () => {
  const { store } = memoryStore();
  const session = makeSession(store);
  startRunning(store, session.sessionId);
  const snapshot = store.snapshot();
  assert.equal(snapshot.schemaVersion, 1);

  const other = createSessionStore({ now: () => 2_000 });
  const restored = ensure(other.restore(snapshot));
  assert.equal(restored.restored, 1);
  assert.deepEqual(other.get(session.sessionId), store.get(session.sessionId));
  assert.equal(restored.events[0]?.type, "snapshot_restored");
});

test("restauration : snapshot invalide refusé sans altérer le store", () => {
  const { store } = memoryStore();
  makeSession(store, { sessionId: "keep" });
  const invalid = { schemaVersion: 1, savedAt: 1, sessions: [{ sessionId: "x" }] };
  const restored = store.restore(invalid);
  assert.equal(restored.ok, false);
  if (!restored.ok) assert.equal(restored.code, "invalid_snapshot");
  assert.equal(store.list().length, 1);
  assert.deepEqual(validateSnapshot(invalid).ok, false);
});

test("parseSessionSnapshot refuse un JSON invalide", () => {
  assert.throws(() => parseSessionSnapshot("{"), SessionSnapshotError);
});

test("sérialisation et validation du snapshot", () => {
  const { store } = memoryStore();
  makeSession(store);
  const serialized = serializeSnapshot(store.snapshot());
  const parsed = parseSessionSnapshot(serialized);
  assert.equal(parsed.sessions.length, 1);
  assert.equal(validateSnapshot(parsed).ok, true);
});

test("purge contrôlée des sessions terminales anciennes", () => {
  const harness = memoryStore();
  const cancelled = makeSession(harness.store, { sessionId: "old", correlationId: "c-old" });
  ensure(harness.store.transition(cancelled.sessionId, "cancelled", { at: 1_010 }));
  const running = makeSession(harness.store, { sessionId: "live", correlationId: "c-live" });
  startRunning(harness.store, running.sessionId);
  harness.set(10_000);
  const purged = harness.store.purge({ olderThanMs: 5_000 });
  assert.deepEqual(purged.removed, ["old"]);
  assert.equal(harness.store.get("old"), null);
  assert.ok(harness.store.get("live") !== null);
});

test("événements d'audit convertibles pour l'agrégateur", () => {
  const { store } = memoryStore();
  const session = makeSession(store);
  const started = ensure(store.transition(session.sessionId, "queued", { at: 1_010 }));
  const running = ensure(store.transition(session.sessionId, "running", { at: 1_011 }));
  const event = running.events[0] ?? started.events[0];
  assert.ok(event !== undefined);
  const record = toSessionAuditRecord(event);
  assert.equal(record.tool, "medical_agent_session");
  assert.equal(record.verdict, "PASS");
  assert.equal(record.sessionId, session.correlationId);
  assert.equal(typeof record.ts, "string");
});

test("horloge injectée : les dates par défaut suivent l'horloge", () => {
  let now = 5_000;
  const store = createSessionStore({ now: () => now });
  const session = ensure(
    store.create({ missionId: "m", parent: "hub", agent: "content", taskKind: "medical_content" }),
  ).session;
  assert.equal(session.createdAt, 5_000);
  now = 6_000;
  const beat = ensure(store.transition(session.sessionId, "queued"));
  assert.equal(beat.session.updatedAt, 6_000);
});

test("déterminisme : deux stores identiques produisent le même snapshot", () => {
  const first = memoryStore();
  const second = memoryStore();
  for (const harness of [first, second]) {
    const session = makeSession(harness.store);
    startRunning(harness.store, session.sessionId);
  }
  assert.deepEqual(first.store.snapshot(), second.store.snapshot());
});

test("conversion ChildTask pour la coordination", () => {
  const { store } = memoryStore();
  const session = makeSession(store);
  startRunning(store, session.sessionId);
  const running = store.get(session.sessionId);
  assert.ok(running !== null);
  assert.equal(toChildTask(running).status, "running");
  ensure(store.transition(session.sessionId, "completed", {
    at: 1_020,
    result: { ok: true, summary: "ok", evidence: null },
  }));
  const done = store.get(session.sessionId);
  assert.ok(done !== null);
  assert.equal(toChildTask(done).status, "done");
});

test("planRecovery : retry, escalade et staleness", () => {
  const harness = memoryStore();
  const retryable = makeSession(harness.store, { sessionId: "retry", correlationId: "r1" });
  startRunning(harness.store, retryable.sessionId);
  ensure(harness.store.transition(retryable.sessionId, "failed", {
    at: 1_020,
    error: { code: "NET", message: "transitoire", recoverable: true },
  }));

  const fatal = makeSession(harness.store, { sessionId: "fatal", correlationId: "r2" });
  startRunning(harness.store, fatal.sessionId);
  ensure(harness.store.transition(fatal.sessionId, "failed", {
    at: 1_020,
    error: { code: "BAD", message: "fatale", recoverable: false },
  }));

  const blocked = makeSession(harness.store, { sessionId: "blocked", correlationId: "r3" });
  startRunning(harness.store, blocked.sessionId);
  ensure(harness.store.transition(blocked.sessionId, "blocked", { at: 1_020 }));

  const stalled = makeSession(harness.store, { sessionId: "stalled", correlationId: "r4" });
  startRunning(harness.store, stalled.sessionId);

  const actions = harness.store.planRecovery({ now: 20_000, staleAfterMs: 5_000 });
  const byId = new Map<string, string>(
    actions.map((action) => [action.sessionId, action.action] as const),
  );
  assert.equal(byId.get("retry"), "retry");
  assert.equal(byId.get("fatal"), "escalate");
  assert.equal(byId.get("blocked"), "escalate");
  assert.equal(byId.get("stalled"), "escalate");
});

test("validateSession signale les champs incohérents", () => {
  const { store } = memoryStore();
  const session = makeSession(store);
  assert.deepEqual(validateSession(session), []);
  const broken = { ...session, status: "weird" as never, attempts: -1 };
  assert.ok(validateSession(broken).length >= 2);
});

test("une transition directe non planifiée est refusée", () => {
  const { store } = memoryStore();
  const session = makeSession(store);
  const skipped = store.transition(session.sessionId, "running", { at: 1_010 });
  assert.equal(skipped.ok, false);
  if (!skipped.ok) assert.equal(skipped.code, "invalid_transition");
});

test("transitionSession pure ne mute pas la session d'origine", () => {
  const { store } = memoryStore();
  const session = makeSession(store);
  const queued = transitionSession(session, "queued", { at: 1_010 });
  assert.equal(session.status, "created");
  assert.equal(queued.session.status, "queued");
  assert.notEqual(queued.session, session);
});

test("budget de tentatives : la 3e tentative est la dernière", () => {
  const { store } = memoryStore();
  const session = makeSession(store, { maxAttempts: 3 });
  startRunning(store, session.sessionId); // 1
  ensure(store.transition(session.sessionId, "failed", {
    at: 1_020,
    error: { code: "NET", message: "x", recoverable: true },
  }));
  ensure(store.retry(session.sessionId));
  ensure(store.transition(session.sessionId, "running", { at: 1_030 })); // 2
  ensure(store.transition(session.sessionId, "failed", {
    at: 1_040,
    error: { code: "NET", message: "x", recoverable: true },
  }));
  ensure(store.retry(session.sessionId));
  ensure(store.transition(session.sessionId, "running", { at: 1_050 })); // 3
  ensure(store.transition(session.sessionId, "failed", {
    at: 1_060,
    error: { code: "NET", message: "x", recoverable: true },
  }));
  const fourth = store.retry(session.sessionId);
  assert.equal(fourth.ok, false);
  if (!fourth.ok) assert.equal(fourth.code, "max_attempts");
});

test("snapshot : délégation dupliquée refusée à la restauration", () => {
  const { store } = memoryStore();
  const first = makeSession(store, { sessionId: "a", correlationId: "same" });
  const snapshot = store.snapshot();
  const duplicated = {
    ...snapshot,
    sessions: [snapshot.sessions[0], { ...first, sessionId: "b" }],
  };
  const validation = validateSnapshot(duplicated);
  assert.equal(validation.ok, false);
  if (!validation.ok) assert.match(validation.reason, /délégation dupliquée/);
});
