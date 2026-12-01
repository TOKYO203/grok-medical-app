import assert from "node:assert/strict";
import test from "node:test";
import type { Mission } from "./mission-types.ts";
import {
  MISSION_SCHEMA_VERSION,
  MissionSnapshotError,
  createMemoryStore,
  parseMission,
  serializeMission,
} from "./mission-persistence.ts";

function makeMission(): Mission {
  return {
    id: "m1",
    objective: "objectif",
    constraints: ["contrainte"],
    plan: {
      missionId: "m1",
      objective: "objectif",
      constraints: ["contrainte"],
      risk: "medium",
      criteria: ["critère"],
      tasks: [],
      order: [],
    },
    status: "running",
    tasks: {
      t1: { status: "done", attempts: 1, lastError: null, startedAt: 1, finishedAt: 2 },
    },
    verification: [
      { taskId: "t1", tool: "medical_dev_run", command: "typecheck", outcome: "refused", detail: "sandbox partielle", at: 2 },
    ],
    filesChanged: ["src/a.ts"],
    events: [],
    version: 3,
    lease: null,
    cancelReason: null,
    createdAt: 1,
    updatedAt: 2,
  };
}

test("le snapshot fait un aller-retour fidèle", () => {
  const mission = makeMission();
  const parsed = parseMission(serializeMission(mission));
  assert.equal(parsed.mission.id, "m1");
  assert.equal(parsed.mission.status, "running");
  assert.equal(parsed.mission.tasks.t1?.status, "done");
  assert.equal(parsed.mission.verification[0]?.outcome, "refused");
  assert.equal(parsed.mission.version, 3);
});

test("un JSON invalide est refusé", () => {
  assert.throws(() => parseMission("{"), MissionSnapshotError);
});

test("une version de schéma inconnue est refusée", () => {
  assert.throws(() => parseMission(JSON.stringify({ schemaVersion: 99, mission: makeMission() })), /schemaVersion/);
});

test("un statut inconnu est refusé", () => {
  const mission = makeMission();
  const broken = { ...mission, status: "done-ish" };
  assert.throws(() => parseMission(JSON.stringify({ schemaVersion: 1, mission: broken })), /statut/);
});

test("un statut de tâche inconnu est refusé", () => {
  const mission = makeMission();
  const broken = {
    ...mission,
    tasks: {
      t1: { status: "weird", attempts: 0, lastError: null, startedAt: null, finishedAt: null },
    },
  };
  assert.throws(
    () => parseMission(JSON.stringify({ schemaVersion: 1, mission: broken })),
    /statut de tâche/,
  );
});

test("des tentatives non entières sont refusées", () => {
  const mission = makeMission();
  const broken = {
    ...mission,
    tasks: {
      t1: { status: "done", attempts: 1.5, lastError: null, startedAt: null, finishedAt: null },
    },
  };
  assert.throws(
    () => parseMission(JSON.stringify({ schemaVersion: 1, mission: broken })),
    /tentatives invalides/,
  );
});

test("le store mémoire applique un compare-and-set sur la version", async () => {
  const store = createMemoryStore();
  const mission = makeMission();
  const snapshot = { schemaVersion: MISSION_SCHEMA_VERSION, mission };

  const created = await store.save(snapshot, 0);
  assert.deepEqual(created, { ok: true });

  const stale = await store.save({ schemaVersion: MISSION_SCHEMA_VERSION, mission: { ...mission, version: 4 } }, 0);
  assert.deepEqual(stale, { ok: false, reason: "conflict" });

  const loaded = await store.load("m1");
  assert.ok(loaded !== null);
  assert.equal(loaded?.mission.version, 3);
});

test("un snapshot absent renvoie null", async () => {
  const store = createMemoryStore();
  assert.equal(await store.load("inconnue"), null);
});
