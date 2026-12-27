import assert from "node:assert/strict";
import test from "node:test";
import type { OptimusSyncSnapshot } from "./optimus-sync-model.ts";
import { optimusSyncSnapshotSchema } from "./optimus-sync-model.ts";
import {
  pushOptimusSnapshotWithRecovery,
  type OptimusSnapshotPushResult,
} from "./optimus-sync-recovery.ts";

function snapshot(overrides: Partial<OptimusSyncSnapshot> = {}): OptimusSyncSnapshot {
  return optimusSyncSnapshotSchema.parse({
    version: 1,
    profile: {
      displayName: "Alice",
      optimusId: "OM-A1B2C3D4",
      studyYear: 5,
      studyLevel: 5,
      country: "Madagascar",
      faculty: "Faculté A",
      goal: "edn",
      prioritySubjects: ["Cardiologie"],
      avatar: "stethoscope",
      cover: "hautes-terres",
      onboarded: true,
    },
    xp: 100,
    streak: 2,
    lastActiveDay: "2026-09-14",
    weeklyXp: 100,
    weeklyKey: "2026-W38",
    daily: { key: "2026-09-14", answered: 5, xp: 100 },
    progress: {},
    badges: [],
    casesCompleted: [],
    diagnosticsCompleted: [],
    reviewsSucceeded: 0,
    ...overrides,
  });
}

function response(
  overrides: Partial<OptimusSnapshotPushResult> = {},
): OptimusSnapshotPushResult {
  return {
    ok: true,
    conflict: false,
    suspended: false,
    snapshot: snapshot(),
    revision: 2,
    ...overrides,
  };
}

test("initialization merges a competing device and retries with its latest revision", async () => {
  const local = snapshot({ xp: 240, badges: ["local-badge"] });
  const remote = snapshot({ xp: 180, badges: ["remote-badge"] });
  const calls: Array<{ baseRevision: number | null; snapshot: OptimusSyncSnapshot }> = [];

  const result = await pushOptimusSnapshotWithRecovery({
    snapshot: local,
    baseRevision: 3,
    preferLocalProfile: true,
    push: async (input) => {
      calls.push(input);
      if (calls.length === 1) {
        return response({
          ok: false,
          conflict: true,
          snapshot: remote,
          revision: 4,
        });
      }
      return response({
        snapshot: input.snapshot,
        revision: 5,
      });
    },
  });

  assert.equal(calls.length, 2);
  assert.equal(calls[0]?.baseRevision, 3);
  assert.equal(calls[1]?.baseRevision, 4);
  assert.equal(calls[1]?.snapshot.xp, 240);
  assert.deepEqual(new Set(calls[1]?.snapshot.badges), new Set(["local-badge", "remote-badge"]));
  assert.equal(result.ok, true);
  assert.equal(result.revision, 5);
  assert.deepEqual(new Set(result.snapshot?.badges ?? []), new Set(["local-badge", "remote-badge"]));
});

test("initialization stops after one retry instead of silently accepting a second conflict", async () => {
  let calls = 0;
  await assert.rejects(
    pushOptimusSnapshotWithRecovery({
      snapshot: snapshot({ xp: 240 }),
      baseRevision: null,
      preferLocalProfile: false,
      push: async () => {
        calls += 1;
        return response({
          ok: false,
          conflict: true,
          snapshot: snapshot({ xp: 300 + calls }),
          revision: calls + 1,
        });
      },
    }),
    /conflit de synchronisation persistant/i,
  );
  assert.equal(calls, 2);
});

test("a suspended cloud sync is returned without retrying", async () => {
  let calls = 0;
  const result = await pushOptimusSnapshotWithRecovery({
    snapshot: snapshot(),
    baseRevision: null,
    preferLocalProfile: false,
    push: async () => {
      calls += 1;
      return response({
        ok: false,
        suspended: true,
        snapshot: null,
      });
    },
  });

  assert.equal(calls, 1);
  assert.equal(result.suspended, true);
});
