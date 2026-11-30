import assert from "node:assert/strict";
import test from "node:test";
import type { Mission, MissionStatus } from "./mission-types.ts";
import {
  MissionTransitionError,
  allTasksSettled,
  canTransition,
  canTransitionTask,
  readyTasks,
  setMissionStatus,
  setTaskStatus,
} from "./mission-state-machine.ts";

function makeMission(status: MissionStatus): Mission {
  return {
    id: "m1",
    objective: "objectif de test",
    constraints: [],
    plan: {
      missionId: "m1",
      objective: "objectif de test",
      constraints: [],
      risk: "low",
      criteria: ["critère"],
      tasks: [],
      order: [],
    },
    status,
    tasks: {},
    verification: [],
    filesChanged: [],
    events: [],
    version: 0,
    lease: null,
    cancelReason: null,
    createdAt: 0,
    updatedAt: 0,
  };
}

test("les transitions légales sont autorisées", () => {
  assert.equal(canTransition("pending", "analyzing"), true);
  assert.equal(canTransition("planned", "running"), true);
  assert.equal(canTransition("running", "validating"), true);
  assert.equal(canTransition("validating", "completed"), true);
  assert.equal(canTransition("blocked", "running"), true);
  assert.equal(canTransition("failed", "running"), true);
  assert.equal(canTransition("cancelled", "running"), true);
});

test("les transitions illégales sont refusées", () => {
  assert.equal(canTransition("completed", "running"), false);
  assert.equal(canTransition("pending", "running"), false);
  assert.equal(canTransition("planned", "completed"), false);
});

test("une transition interdite lève et ne modifie pas le statut", () => {
  const mission = makeMission("completed");
  assert.throws(() => setMissionStatus(mission, "running", 1), MissionTransitionError);
  assert.equal(mission.status, "completed");
  assert.equal(mission.events.length, 0);
});

test("une annulation est possible depuis running et laisse une trace", () => {
  const mission = makeMission("running");
  setMissionStatus(mission, "cancelled", 42, "arrêt demandé");
  assert.equal(mission.status, "cancelled");
  assert.equal(mission.updatedAt, 42);
  assert.match(mission.events[0]?.detail ?? "", /running -> cancelled/);
});

test("les transitions de tâche sont contrôlées", () => {
  assert.equal(canTransitionTask("pending", "ready"), true);
  assert.equal(canTransitionTask("failed", "ready"), true);
  assert.equal(canTransitionTask("done", "running"), false);
  const mission = makeMission("running");
  mission.tasks.t1 = { status: "pending", attempts: 0, lastError: null, startedAt: null, finishedAt: null };
  setTaskStatus(mission, "t1", "ready", 1);
  assert.equal(mission.tasks.t1?.status, "ready");
  assert.throws(() => setTaskStatus(mission, "t1", "done", 2), /task_transition/);
  assert.throws(() => setTaskStatus(mission, "absent", "done", 2), /task_not_found/);
});

test("readyTasks respecte les dépendances et l'ordre du plan", () => {
  const mission = makeMission("running");
  mission.plan.tasks = [
    { id: "t1", title: "analyse", kind: "analyze", priority: "P1", risk: "low", dependsOn: [], successCriteria: ["x"], allowedTools: ["read"] },
    { id: "t2", title: "suite", kind: "implement", priority: "P1", risk: "low", dependsOn: ["t1"], successCriteria: ["y"], allowedTools: ["edit"] },
  ];
  mission.plan.order = ["t1", "t2"];
  mission.tasks.t1 = { status: "pending", attempts: 0, lastError: null, startedAt: null, finishedAt: null };
  mission.tasks.t2 = { status: "pending", attempts: 0, lastError: null, startedAt: null, finishedAt: null };

  assert.deepEqual(readyTasks(mission), ["t1"]);
  mission.tasks.t1.status = "done";
  assert.deepEqual(readyTasks(mission), ["t2"]);
  assert.equal(allTasksSettled(mission), false);
  mission.tasks.t2.status = "skipped";
  assert.equal(allTasksSettled(mission), true);
});
