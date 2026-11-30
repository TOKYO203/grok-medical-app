import assert from "node:assert/strict";
import test from "node:test";
import type { MissionTask } from "./mission-types.ts";
import type {
  ExecutionOutcome,
  TaskVerifier,
  ToolInvoker,
  VerificationResult,
} from "./mission-engine.ts";
import { MissionEngine } from "./mission-engine.ts";
import { createMemoryStore, type MissionStore } from "./mission-persistence.ts";
import type { PermissionPolicy } from "./mission-permissions.ts";
import { buildReport } from "./mission-report.ts";

const POLICY: PermissionPolicy = {
  allowedTools: ["read", "edit", "medical_dev_run"],
  allowedCommands: ["typecheck"],
};

const TOOLS = ["read", "edit", "medical_dev_run"];

function toolForTask(task: MissionTask): { tool: string; command: string | null } {
  if (task.kind === "verify") return { tool: "medical_dev_run", command: "typecheck" };
  return { tool: task.kind === "implement" ? "edit" : "read", command: null };
}

type Harness = {
  engine: MissionEngine;
  store: MissionStore;
  calls: string[];
};

function harness(options: {
  invoke?: ToolInvoker;
  verify?: TaskVerifier;
  policy?: PermissionPolicy;
  maxAttempts?: number;
  store?: MissionStore;
} = {}): Harness {
  const store = options.store ?? createMemoryStore();
  const calls: string[] = [];
  let clock = 1_000;
  const invoke: ToolInvoker =
    options.invoke ??
    (async (): Promise<ExecutionOutcome> => ({ status: "success" }));
  const verify: TaskVerifier =
    options.verify ??
    (async () => ({ outcome: "passed", tool: "test", detail: "ok" }));
  const engine = new MissionEngine({
    store,
    invoke: async (call, signal) => {
      calls.push(call.task.id);
      return invoke(call, signal);
    },
    verify,
    toolForTask,
    policy: options.policy ?? POLICY,
    maxAttempts: options.maxAttempts ?? 2,
    now: () => (clock += 1),
    ownerId: "owner-test",
    idFactory: () => "m1",
  });
  return { engine, store, calls };
}

test("une mission sans incident se termine vérifiée", async () => {
  const { engine, calls } = harness();
  const mission = await engine.create({
    objective: "corriger le typecheck et ajouter les tests",
    allowedTools: TOOLS,
  });
  assert.equal(mission.status, "planned");
  assert.equal(mission.plan.tasks.length, 5);

  const finished = await engine.start(mission.id);
  assert.equal(finished.status, "completed");
  assert.deepEqual(calls, ["t1", "t2", "t3", "t4"]);

  const report = buildReport(finished);
  assert.equal(report.honestSuccess, true);
  assert.equal(report.verifications.passed, 4);
  assert.equal(report.verifications.refused, 0);
  assert.equal(report.tasks.unfinished.length, 0);
  assert.deepEqual(report.filesChanged, []);
});

test("un refus du sandbox bloque la mission et n'est pas présenté comme un succès", async () => {
  const { engine } = harness({
    invoke: async (): Promise<ExecutionOutcome> => ({
      status: "refused",
      detail: "DEV_SANDBOX_PARTIAL: refusing to run with partial sandbox enforcement",
    }),
  });
  const mission = await engine.create({ objective: "corriger le typecheck", allowedTools: TOOLS });
  const finished = await engine.start(mission.id);

  assert.equal(finished.status, "blocked");
  assert.equal(finished.tasks.t1?.status, "blocked");
  const report = buildReport(finished);
  assert.equal(report.honestSuccess, false);
  assert.equal(report.verifications.refused, 1);
  assert.equal(report.unverified, true);
  assert.match(report.residualRisks.join(" "), /refusée/);
  assert.equal(report.executedCommands[0]?.command, null);
});

test("une permission manquante arrête la mission avant l'exécution", async () => {
  const { engine, calls } = harness({
    policy: { allowedTools: ["read"], allowedCommands: [] },
  });
  const mission = await engine.create({ objective: "corriger le typecheck", allowedTools: TOOLS });
  const finished = await engine.start(mission.id);

  assert.equal(finished.status, "blocked");
  // Seule l'analyse (outil read) a été exécutée ; l'implémentation (edit) est refusée.
  assert.deepEqual(calls, ["t1"]);
  const report = buildReport(finished);
  assert.match(JSON.stringify(report.executedCommands), /outil absent de la politique/);
});

test("une interruption propre annule la mission", async () => {
  const { engine, calls } = harness();
  const mission = await engine.create({ objective: "corriger le typecheck", allowedTools: TOOLS });
  const controller = new AbortController();
  controller.abort();
  const finished = await engine.start(mission.id, controller.signal);
  assert.equal(finished.status, "cancelled");
  assert.equal(finished.cancelReason, "mission interrompue");
  assert.deepEqual(calls, []);
});

test("les tentatives sont bornées sur une erreur transitoire", async () => {
  const { engine, calls } = harness({
    invoke: async (): Promise<ExecutionOutcome> => {
      return { status: "failed", detail: "ETIMEDOUT" };
    },
  });
  const mission = await engine.create({ objective: "corriger le typecheck", allowedTools: TOOLS });
  const finished = await engine.start(mission.id);
  assert.equal(finished.status, "failed");
  assert.equal(finished.tasks.t1?.attempts, 2);
  assert.deepEqual(calls, ["t1", "t1"]);
});

test("la reprise ne rejoue pas les tâches déjà validées", async () => {
  let count = 0;
  const { engine, calls } = harness({
    invoke: async (): Promise<ExecutionOutcome> => {
      count += 1;
      if (count === 3) return { status: "refused", detail: "sandbox partielle" };
      return { status: "success" };
    },
  });
  const mission = await engine.create({ objective: "corriger le typecheck", allowedTools: TOOLS });
  const first = await engine.start(mission.id);
  assert.equal(first.status, "blocked");
  const doneBefore = first.tasks.t1?.finishedAt;
  assert.deepEqual(calls, ["t1", "t2", "t3"]);

  const resumed = await engine.resume(mission.id);
  assert.equal(resumed.status, "completed");
  assert.deepEqual(calls, ["t1", "t2", "t3", "t3"]);
  assert.equal(resumed.tasks.t1?.finishedAt, doneBefore);
  assert.equal(resumed.tasks.t2?.attempts, 1);
});

test("le verrou empêche deux exécutions concurrentes", async () => {
  const { engine, store } = harness();
  const mission = await engine.create({ objective: "corriger le typecheck", allowedTools: TOOLS });
  const snapshot = await store.load(mission.id);
  assert.ok(snapshot !== null);
  const locked = {
    ...snapshot.mission,
    status: "running" as const,
    lease: { ownerId: "autre-onglet", expiresAt: Date.now() + 60_000 },
  };
  await store.save({ schemaVersion: 1, mission: locked }, snapshot.mission.version);

  await assert.rejects(() => engine.resume(mission.id), /déjà en cours/);
});

test("un refus levé par l'adaptateur reste refused et n'est jamais réessayé", async () => {
  const { engine, calls } = harness({
    maxAttempts: 3,
    invoke: async (): Promise<ExecutionOutcome> => {
      throw new Error("DEV_SANDBOX_PARTIAL: refusing to run with partial sandbox enforcement");
    },
  });
  const mission = await engine.create({ objective: "corriger le typecheck", allowedTools: TOOLS });
  const finished = await engine.start(mission.id);

  assert.equal(finished.status, "blocked");
  assert.deepEqual(calls, ["t1"]);
  assert.equal(finished.tasks.t1?.attempts, 1);
  assert.equal(finished.verification[0]?.outcome, "refused");
  assert.match(finished.verification[0]?.detail ?? "", /^DEV_SANDBOX_PARTIAL/);
});

test("un statut d'exécution hors contrat n'est jamais un succès", async () => {
  const { engine, calls } = harness({
    invoke: async (): Promise<ExecutionOutcome> =>
      ({ status: "done" } as unknown as ExecutionOutcome),
  });
  const mission = await engine.create({ objective: "corriger le typecheck", allowedTools: TOOLS });
  const finished = await engine.start(mission.id);

  assert.equal(finished.status, "blocked");
  assert.equal(finished.tasks.t1?.status, "failed");
  assert.match(finished.tasks.t1?.lastError ?? "", /invalid_outcome/);
  assert.deepEqual(calls, ["t1"]);
});

test("un résultat de vérification hors contrat est traité comme un échec", async () => {
  const { engine } = harness({
    maxAttempts: 1,
    verify: async () => ({ outcome: "maybe" } as unknown as VerificationResult),
  });
  const mission = await engine.create({ objective: "corriger le typecheck", allowedTools: TOOLS });
  const finished = await engine.start(mission.id);

  assert.equal(finished.status, "failed");
  assert.equal(finished.tasks.t1?.status, "failed");
  assert.match(finished.tasks.t1?.lastError ?? "", /invalid verification result/);
  assert.equal(finished.verification.some((record) => record.outcome === "passed"), false);
});

test("la reprise refuse une mission qui n'a jamais été planifiée", async () => {
  const { engine, store } = harness();
  const mission = await engine.create({ objective: "corriger le typecheck", allowedTools: TOOLS });
  const snapshot = await store.load(mission.id);
  assert.ok(snapshot !== null);
  const pending = { ...snapshot.mission, status: "pending" as const };
  await store.save({ schemaVersion: 1, mission: pending }, snapshot.mission.version);

  await assert.rejects(() => engine.resume(mission.id), /non planifiée/);
});
