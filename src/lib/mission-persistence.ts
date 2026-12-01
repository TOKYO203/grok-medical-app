/**
 * Persistance et reprise.
 *
 * Format : enveloppe versionnée `{ schemaVersion: 1, mission }` sérialisée en
 * JSON. La reprise ne rejoue jamais une tâche `done` : l'état complet des tâches
 * et des validations est dans le snapshot.
 *
 * Concurrence : le store implémente un compare-and-set sur `version` — une
 * écriture avec une version attendue périmée échoue (`conflict`), ce qui évite
 * les doubles exécutions entre deux onglets ou deux workers. Le verrou
 * d'exécution (`lease`) est géré par le moteur au-dessus de ce CAS.
 */
import type { Mission, MissionStatus, TaskStatus } from "./mission-types.ts";

export const MISSION_SCHEMA_VERSION = 1 as const;

export type MissionSnapshot = {
  schemaVersion: typeof MISSION_SCHEMA_VERSION;
  mission: Mission;
};

export type SaveResult = { ok: true } | { ok: false; reason: "conflict" | "invalid" };

export interface MissionStore {
  load(missionId: string): Promise<MissionSnapshot | null>;
  /**
   * Sauvegarde atomique si la version stockée est `expectedVersion`.
   * `expectedVersion` 0 = création.
   */
  save(snapshot: MissionSnapshot, expectedVersion: number): Promise<SaveResult>;
}

export class MissionSnapshotError extends Error {
  readonly code = "mission_snapshot";

  constructor(message: string) {
    super(message);
    this.name = "MissionSnapshotError";
  }
}

const STATUSES: readonly MissionStatus[] = [
  "pending",
  "analyzing",
  "planned",
  "running",
  "validating",
  "blocked",
  "failed",
  "completed",
  "cancelled",
];

const TASK_STATUSES: readonly TaskStatus[] = [
  "pending",
  "ready",
  "running",
  "done",
  "failed",
  "blocked",
  "skipped",
];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function serializeMission(mission: Mission): string {
  const snapshot: MissionSnapshot = { schemaVersion: MISSION_SCHEMA_VERSION, mission };
  return JSON.stringify(snapshot);
}

/** Parse et valide le strict nécessaire ; refuse tout snapshot incohérent. */
export function parseMission(raw: string): MissionSnapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new MissionSnapshotError("JSON invalide");
  }
  if (!isObject(parsed)) throw new MissionSnapshotError("snapshot non objet");
  if (parsed.schemaVersion !== MISSION_SCHEMA_VERSION) {
    throw new MissionSnapshotError(`schemaVersion non supportée: ${String(parsed.schemaVersion)}`);
  }
  const mission = parsed.mission;
  if (!isObject(mission)) throw new MissionSnapshotError("mission absente");
  if (typeof mission.id !== "string" || mission.id.length === 0) {
    throw new MissionSnapshotError("id de mission invalide");
  }
  if (typeof mission.status !== "string" || !STATUSES.includes(mission.status as MissionStatus)) {
    throw new MissionSnapshotError("statut de mission invalide");
  }
  if (typeof mission.version !== "number" || !Number.isInteger(mission.version) || mission.version < 0) {
    throw new MissionSnapshotError("version invalide");
  }
  if (!Array.isArray(mission.verification) || !Array.isArray(mission.events)) {
    throw new MissionSnapshotError("journal invalide");
  }
  if (!isObject(mission.tasks) || !isObject(mission.plan)) {
    throw new MissionSnapshotError("état des tâches ou plan manquant");
  }
  if (!Array.isArray(mission.plan.tasks) || !Array.isArray(mission.plan.order)) {
    throw new MissionSnapshotError("plan invalide");
  }
  for (const [taskId, state] of Object.entries(mission.tasks)) {
    if (!isObject(state)) throw new MissionSnapshotError(`tâche invalide: ${taskId}`);
    if (typeof state.status !== "string" || !TASK_STATUSES.includes(state.status as TaskStatus)) {
      throw new MissionSnapshotError(`statut de tâche invalide: ${taskId}`);
    }
    if (typeof state.attempts !== "number" || !Number.isInteger(state.attempts) || state.attempts < 0) {
      throw new MissionSnapshotError(`tentatives invalides: ${taskId}`);
    }
  }
  return { schemaVersion: MISSION_SCHEMA_VERSION, mission: mission as unknown as Mission };
}

/**
 * Store mémoire qui sérialise réellement (JSON) : il exerce le même chemin que
 * le stockage durable et sert de faux serveur pour les tests.
 */
export function createMemoryStore(): MissionStore {
  const rows = new Map<string, { version: number; raw: string }>();
  return {
    async load(missionId) {
      const row = rows.get(missionId);
      return row === undefined ? null : parseMission(row.raw);
    },
    async save(snapshot, expectedVersion) {
      const currentVersion = rows.get(snapshot.mission.id)?.version ?? 0;
      if (currentVersion !== expectedVersion) return { ok: false, reason: "conflict" };
      rows.set(snapshot.mission.id, {
        version: snapshot.mission.version,
        raw: serializeMission(snapshot.mission),
      });
      return { ok: true };
    },
  };
}
