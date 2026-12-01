/**
 * Point d'entrée public du moteur de missions autonomes.
 *
 * Exemple d'assemblage (l'hôte fournit les ports) :
 *
 * ```ts
 * const engine = new MissionEngine({
 *   store: createMemoryStore(),
 *   policy: DEV_POLICY,
 *   toolForTask: (task) =>
 *     task.kind === "verify"
 *       ? { tool: "medical_dev_run", command: "typecheck" }
 *       : { tool: "read", command: null },
 *   invoke: async (call) => adapter.run(call, signal), // refuse si sandbox partielle
 *   verify: async (call) => adapter.verify(call),
 *   idFactory: () => `mission-${crypto.randomUUID()}`,
 * });
 * ```
 */
export * from "./mission-types.ts";
export {
  MISSION_TRANSITIONS,
  TASK_TRANSITIONS,
  MissionTransitionError,
  allTasksSettled,
  canTransition,
  canTransitionTask,
  readyTasks,
  setMissionStatus,
  setTaskStatus,
} from "./mission-state-machine.ts";
export {
  MissionPlanError,
  buildTasks,
  classifyRisk,
  decomposeObjective,
  planMission,
  topologicalOrder,
  validatePlan,
} from "./mission-planner.ts";
export {
  DEV_POLICY,
  FORBIDDEN_TOOLS,
  checkPermission,
  type PermissionDecision,
  type PermissionPolicy,
  type PermissionRequest,
} from "./mission-permissions.ts";
export {
  classifyFailure,
  retryDecision,
  type FailureKind,
  type RetryDecision,
  type RetryInput,
} from "./mission-retry.ts";
export {
  appendVerification,
  detectRegressions,
  hasBlockingFailure,
  hasPassed,
  latestCounts,
  latestOutcomes,
  outcomeFromError,
  verificationSummary,
  type VerificationCounts,
} from "./mission-verification.ts";
export {
  MISSION_SCHEMA_VERSION,
  MissionSnapshotError,
  createMemoryStore,
  parseMission,
  serializeMission,
  type MissionSnapshot,
  type MissionStore,
  type SaveResult,
} from "./mission-persistence.ts";
export {
  MissionEngine,
  MissionLockedError,
  MissionNotFoundError,
  MissionStoreError,
  type EngineOptions,
  type ExecutionOutcome,
  type Invocation,
  type TaskVerifier,
  type ToolInvoker,
  type VerificationResult,
} from "./mission-engine.ts";
export { buildReport, renderReportMarkdown, type MissionReport } from "./mission-report.ts";
