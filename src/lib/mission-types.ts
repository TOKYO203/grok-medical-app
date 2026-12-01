/**
 * Autonomous Development Engine — types partagés.
 *
 * Module sans dépendance React/DOM : il est chargeable sous
 * `node --experimental-strip-types` (aucune syntaxe non effaçable) et testable
 * en isolation. Le moteur n'exécute rien lui-même : il reçoit des ports
 * (`invoke`, `verify`, `store`) fournis par l'hôte.
 */

/** Cycle de vie d'une mission. Transitions contrôlées dans `mission-state-machine.ts`. */
export type MissionStatus =
  | "pending"
  | "analyzing"
  | "planned"
  | "running"
  | "validating"
  | "blocked"
  | "failed"
  | "completed"
  | "cancelled";

/** Cycle de vie d'une tâche. */
export type TaskStatus =
  | "pending"
  | "ready"
  | "running"
  | "done"
  | "failed"
  | "blocked"
  | "skipped";

export type Priority = "P0" | "P1" | "P2" | "P3";

export type RiskLevel = "low" | "medium" | "high";

export type TaskKind = "analyze" | "implement" | "verify" | "document";

/**
 * Résultat d'une validation. `not_verified` distingue explicitement
 * « aucun outil n'a pu vérifier » de « la vérification a réussi ».
 */
export type VerificationOutcome = "passed" | "failed" | "refused" | "not_verified";

export type MissionTask = {
  id: string;
  title: string;
  kind: TaskKind;
  priority: Priority;
  risk: RiskLevel;
  dependsOn: string[];
  successCriteria: string[];
  /** Outils que cette tâche est autorisée à utiliser (en plus de la politique). */
  allowedTools: string[];
};

export type MissionRequest = {
  objective: string;
  constraints?: string[];
  /** Outils explicitement disponibles pour la mission. */
  allowedTools?: string[];
};

export type MissionPlan = {
  missionId: string;
  objective: string;
  constraints: string[];
  risk: RiskLevel;
  criteria: string[];
  tasks: MissionTask[];
  /** Ordre topologique (dépendances avant dépendants). */
  order: string[];
};

export type TaskRunState = {
  status: TaskStatus;
  attempts: number;
  lastError: string | null;
  startedAt: number | null;
  finishedAt: number | null;
};

export type VerificationRecord = {
  taskId: string;
  tool: string;
  command: string | null;
  outcome: VerificationOutcome;
  detail: string;
  at: number;
};

export type MissionEvent = {
  at: number;
  type: "status" | "task" | "verification" | "error" | "lease";
  detail: string;
};

export type MissionLease = {
  ownerId: string;
  expiresAt: number;
};

export type Mission = {
  id: string;
  objective: string;
  constraints: string[];
  plan: MissionPlan;
  status: MissionStatus;
  tasks: Record<string, TaskRunState>;
  verification: VerificationRecord[];
  filesChanged: string[];
  events: MissionEvent[];
  /** Compteur de version pour l'écriture optimiste (compare-and-set). */
  version: number;
  /** Verrou d'exécution unique ; `null` hors exécution. */
  lease: MissionLease | null;
  cancelReason: string | null;
  createdAt: number;
  updatedAt: number;
};
