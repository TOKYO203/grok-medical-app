/**
 * Transitions d'état explicites et contrôlées.
 *
 * Toute transition non listée lève une erreur : le moteur ne peut pas passer
 * silencieusement de `completed` à `running` ou de `planned` à `validating`.
 * Le tableau est la seule source de vérité ; les tests le vérifient.
 */
import type { Mission, MissionStatus, TaskStatus } from "./mission-types.ts";

export const MISSION_TRANSITIONS: Record<MissionStatus, MissionStatus[]> = {
  pending: ["analyzing", "cancelled"],
  analyzing: ["planned", "blocked", "failed", "cancelled"],
  planned: ["running", "cancelled"],
  running: ["validating", "blocked", "failed", "cancelled"],
  validating: ["running", "completed", "blocked", "failed", "cancelled"],
  // `blocked` et `failed` restent reprenables après une correction humaine.
  blocked: ["running", "cancelled"],
  failed: ["running", "cancelled"],
  completed: [],
  // Une mission annulée peut être reprise explicitement (jamais automatiquement).
  cancelled: ["running"],
};

export const TASK_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  pending: ["ready", "skipped", "blocked"],
  ready: ["running", "blocked", "skipped"],
  // `running -> ready` couvre la reprise après un arrêt brutal du processus.
  running: ["done", "failed", "blocked", "ready"],
  failed: ["ready", "blocked", "skipped"],
  blocked: ["ready", "skipped"],
  done: [],
  skipped: [],
};

export class MissionTransitionError extends Error {
  readonly code = "mission_transition";
  readonly from: MissionStatus;
  readonly to: MissionStatus;

  constructor(from: MissionStatus, to: MissionStatus) {
    super(`transition interdite: ${from} -> ${to}`);
    this.name = "MissionTransitionError";
    this.from = from;
    this.to = to;
  }
}

export function canTransition(from: MissionStatus, to: MissionStatus): boolean {
  return MISSION_TRANSITIONS[from].includes(to);
}

export function canTransitionTask(from: TaskStatus, to: TaskStatus): boolean {
  return TASK_TRANSITIONS[from].includes(to);
}

/**
 * Applique une transition de mission (mutation contrôlée).
 * @throws MissionTransitionError si la transition n'est pas autorisée.
 */
export function setMissionStatus(
  mission: Mission,
  to: MissionStatus,
  at: number,
  detail = "",
): void {
  if (!canTransition(mission.status, to)) {
    throw new MissionTransitionError(mission.status, to);
  }
  const from = mission.status;
  mission.status = to;
  mission.updatedAt = at;
  mission.events.push({
    at,
    type: "status",
    detail: detail === "" ? `${from} -> ${to}` : `${from} -> ${to}: ${detail}`,
  });
}

/**
 * Applique une transition de tâche.
 * @throws Error("task_not_found") si la tâche n'existe pas.
 * @throws Error("task_transition") si la transition n'est pas autorisée.
 */
export function setTaskStatus(
  mission: Mission,
  taskId: string,
  to: TaskStatus,
  at: number,
): void {
  const state = mission.tasks[taskId];
  if (state === undefined) {
    throw new Error(`task_not_found: ${taskId}`);
  }
  if (!canTransitionTask(state.status, to)) {
    throw new Error(`task_transition: ${taskId} ${state.status} -> ${to}`);
  }
  state.status = to;
  mission.updatedAt = at;
  mission.events.push({ at, type: "task", detail: `${taskId}: ${to}` });
}

/** Tâches dont toutes les dépendances sont `done` (ou `skipped`). */
export function readyTasks(mission: Mission): string[] {
  const done = new Set<string>();
  for (const [id, state] of Object.entries(mission.tasks)) {
    if (state.status === "done" || state.status === "skipped") done.add(id);
  }
  const ready: string[] = [];
  for (const id of mission.plan.order) {
    const state = mission.tasks[id];
    if (state === undefined) continue;
    if (state.status !== "pending" && state.status !== "failed" && state.status !== "ready") continue;
    const task = mission.plan.tasks.find((candidate) => candidate.id === id);
    if (task === undefined) continue;
    if (task.dependsOn.every((dep) => done.has(dep))) ready.push(id);
  }
  return ready;
}

/** Une mission est terminée quand toutes les tâches sont `done` ou `skipped`. */
export function allTasksSettled(mission: Mission): boolean {
  return Object.values(mission.tasks).every(
    (state) => state.status === "done" || state.status === "skipped",
  );
}
