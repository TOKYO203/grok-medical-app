/**
 * Orchestrator Session State — cycle de vie des agents enfants.
 *
 * Noyau pur, isolé, sans I/O : aucune API DSH, aucun lancement d'agent, aucune
 * persistance durable. Le store en mémoire est explicitement **non durable** ;
 * le snapshot est sérialisable et validé avant restauration.
 *
 * Réutilise les types de `agent-orchestrator-policy.ts` (AgentId, AgentTaskKind,
 * OrchestratorEvent, makeCorrelationId) sans modifier ce module.
 */
import type { AgentId, AgentTaskKind, ChildTask, OrchestratorEvent } from "./agent-orchestrator-policy.ts";
import { makeCorrelationId, stableHash } from "./agent-orchestrator-policy.ts";

export type SessionStatus =
  | "created"
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "blocked"
  | "cancelled"
  | "timed_out";

export const SESSION_STATUSES: readonly SessionStatus[] = [
  "created",
  "queued",
  "running",
  "completed",
  "failed",
  "blocked",
  "cancelled",
  "timed_out",
];

export const SESSION_TRANSITIONS: Record<SessionStatus, SessionStatus[]> = {
  created: ["queued", "cancelled"],
  queued: ["running", "cancelled", "blocked"],
  running: ["completed", "failed", "blocked", "timed_out", "cancelled"],
  completed: [],
  // `failed`, `timed_out` et `blocked` ne repassent que par `queued` (nouvelle tentative).
  failed: ["queued"],
  timed_out: ["queued", "failed"],
  blocked: ["queued", "failed", "cancelled"],
  cancelled: [],
};

const TERMINAL_STATUSES: readonly SessionStatus[] = ["completed", "failed", "cancelled", "timed_out"];

export function isTerminal(status: SessionStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

export type SessionResult = {
  ok: boolean;
  summary: string;
  evidence: string | null;
};

export type SessionErrorInfo = {
  code: string;
  message: string;
  recoverable: boolean;
};

/** Une session = une tentative d'exécution d'une tâche déléguée par un parent. */
export type OrchestratorSession = {
  sessionId: string;
  missionId: string;
  correlationId: string;
  /** Lien de délégation : même corrélation + même tâche = même délégation. */
  parent: AgentId;
  agent: AgentId;
  taskKind: AgentTaskKind;
  taskTitle: string;
  status: SessionStatus;
  required: boolean;
  attempts: number;
  maxAttempts: number;
  createdAt: number;
  updatedAt: number;
  lastHeartbeatAt: number | null;
  /** Premier passage à l'état terminal. */
  endedAt: number | null;
  result: SessionResult | null;
  error: SessionErrorInfo | null;
};

export type SessionEventType =
  | "session_created"
  | "session_started"
  | "heartbeat_received"
  | "session_completed"
  | "session_failed"
  | "session_blocked"
  | "session_timed_out"
  | "session_cancelled"
  | "session_retried"
  | "duplicate_prevented"
  | "snapshot_restored";

export type SessionEvent = Omit<OrchestratorEvent, "type"> & { type: SessionEventType };

export class SessionTransitionError extends Error {
  readonly code = "session_transition";

  constructor(message: string) {
    super(message);
    this.name = "SessionTransitionError";
  }
}

export class SessionSnapshotError extends Error {
  readonly code = "session_snapshot";

  constructor(message: string) {
    super(message);
    this.name = "SessionSnapshotError";
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function cloneSession(session: OrchestratorSession): OrchestratorSession {
  return JSON.parse(JSON.stringify(session)) as OrchestratorSession;
}

function event(
  type: SessionEventType,
  session: OrchestratorSession,
  at: number,
  severity: SessionEvent["severity"],
  detail: string,
): SessionEvent {
  return {
    type,
    at,
    agent: session.agent,
    target: null,
    correlationId: session.correlationId,
    severity,
    detail,
  };
}

export function delegationKey(session: Pick<OrchestratorSession, "correlationId" | "taskKind">): string {
  return `${session.correlationId}|${session.taskKind}`;
}

// ---------------------------------------------------------------------------
// Création et validation
// ---------------------------------------------------------------------------

export type CreateSessionInput = {
  sessionId?: string;
  missionId: string;
  correlationId?: string;
  parent: AgentId;
  agent: AgentId;
  taskKind: AgentTaskKind;
  taskTitle?: string;
  required?: boolean;
  maxAttempts?: number;
  createdAt?: number;
};

export function validateSession(session: OrchestratorSession): string[] {
  const issues: string[] = [];
  if (!isNonEmptyString(session.sessionId)) issues.push("sessionId invalide");
  if (!isNonEmptyString(session.missionId)) issues.push("missionId invalide");
  if (!isNonEmptyString(session.correlationId)) issues.push("correlationId invalide");
  if (!isNonEmptyString(session.parent)) issues.push("parent invalide");
  if (!isNonEmptyString(session.agent)) issues.push("agent invalide");
  if (!isNonEmptyString(session.taskKind)) issues.push("taskKind invalide");
  if (!SESSION_STATUSES.includes(session.status)) issues.push("statut invalide");
  if (typeof session.required !== "boolean") issues.push("required invalide");
  if (!Number.isInteger(session.attempts) || session.attempts < 0) issues.push("attempts invalide");
  if (!Number.isInteger(session.maxAttempts) || session.maxAttempts < 1) issues.push("maxAttempts invalide");
  if (!isFiniteNumber(session.createdAt) || session.createdAt < 0) issues.push("createdAt invalide");
  if (!isFiniteNumber(session.updatedAt) || session.updatedAt < session.createdAt) issues.push("updatedAt invalide");
  if (session.lastHeartbeatAt !== null && !isFiniteNumber(session.lastHeartbeatAt)) issues.push("heartbeat invalide");
  if (session.endedAt !== null && !isFiniteNumber(session.endedAt)) issues.push("endedAt invalide");
  const result = session.result as SessionResult | null | undefined;
  if (result !== null && result !== undefined) {
    if (typeof result.ok !== "boolean" || typeof result.summary !== "string") {
      issues.push("résultat invalide");
    }
  }
  const error = session.error as SessionErrorInfo | null | undefined;
  if (error !== null && error !== undefined) {
    if (
      !isNonEmptyString(error.code) ||
      !isNonEmptyString(error.message) ||
      typeof error.recoverable !== "boolean"
    ) {
      issues.push("erreur invalide");
    }
  }
  return issues;
}

function buildSession(input: CreateSessionInput, at: number): OrchestratorSession {
  const correlationId =
    input.correlationId !== undefined && input.correlationId.trim() !== ""
      ? input.correlationId.trim()
      : makeCorrelationId({ from: input.parent, to: input.agent, taskKind: input.taskKind });
  const sessionId =
    input.sessionId !== undefined && input.sessionId.trim() !== ""
      ? input.sessionId.trim()
      : `sess-${correlationId}-${stableHash(input.taskKind)}`;
  return {
    sessionId,
    missionId: input.missionId,
    correlationId,
    parent: input.parent,
    agent: input.agent,
    taskKind: input.taskKind,
    taskTitle: input.taskTitle ?? input.taskKind,
    status: "created",
    required: input.required ?? true,
    attempts: 0,
    maxAttempts: input.maxAttempts ?? 3,
    createdAt: at,
    updatedAt: at,
    lastHeartbeatAt: null,
    endedAt: null,
    result: null,
    error: null,
  };
}

// ---------------------------------------------------------------------------
// Transitions
// ---------------------------------------------------------------------------

export type TransitionContext = {
  at?: number;
  result?: SessionResult;
  error?: SessionErrorInfo;
};

export type TransitionOutcome = {
  session: OrchestratorSession;
  events: SessionEvent[];
};

function completionProblem(session: OrchestratorSession, result: SessionResult | null): string | null {
  if (!session.required) return null;
  if (result === null) return "résultat obligatoire pour une session requise";
  if (!result.ok) return "résultat en échec: une session ne se termine pas en completed";
  if (result.summary.trim() === "") return "résumé de résultat vide";
  return null;
}

/**
 * Applique une transition contrôlée. Lève `SessionTransitionError` si la
 * transition, le résultat ou le budget de tentatives est invalide.
 */
export function transitionSession(
  session: OrchestratorSession,
  to: SessionStatus,
  context: TransitionContext = {},
): TransitionOutcome {
  if (!SESSION_STATUSES.includes(to)) throw new SessionTransitionError(`statut inconnu: ${to}`);
  if (!SESSION_TRANSITIONS[session.status].includes(to)) {
    throw new SessionTransitionError(`transition interdite: ${session.status} -> ${to}`);
  }
  const at = context.at ?? session.updatedAt;

  if (to === "running" && session.attempts >= session.maxAttempts) {
    throw new SessionTransitionError(`nombre maximal de tentatives atteint: ${session.attempts}/${session.maxAttempts}`);
  }

  let result = session.result;
  let error = session.error;
  let attempts = session.attempts;
  let endedAt = session.endedAt;

  if (to === "running") {
    attempts += 1;
  }

  if (to === "completed") {
    const candidate = context.result ?? session.result;
    const problem = completionProblem(session, candidate);
    if (problem !== null) throw new SessionTransitionError(problem);
    result = candidate;
    error = null;
    endedAt = at;
  } else if (to === "failed" || to === "timed_out") {
    error =
      context.error ??
      (to === "timed_out"
        ? { code: "TIMEOUT", message: "session expirée", recoverable: true }
        : { code: "FAILED", message: "échec sans détail", recoverable: false });
    result = null;
    endedAt = at;
  } else if (to === "cancelled") {
    endedAt = at;
  } else if (to === "blocked" && context.error !== undefined) {
    // Un blocage peut porter un motif (STALLED) sans devenir un échec terminal ;
    // sans contexte, l'état d'erreur précédent est conservé (compatibilité).
    error = context.error;
  }

  // Une session réouverte n'est plus terminale : la trace de fin est effacée.
  if (to === "queued" || to === "running" || to === "blocked") {
    endedAt = null;
  }

  const next: OrchestratorSession = {
    ...session,
    status: to,
    attempts,
    updatedAt: Math.max(session.updatedAt, at),
    endedAt,
    result,
    error,
  };

  const events: SessionEvent[] = [];
  const push = (type: SessionEventType, severity: SessionEvent["severity"], detail: string) => {
    events.push(event(type, next, at, severity, detail));
  };
  if (to === "running") push("session_started", "info", `tentative ${attempts}/${session.maxAttempts}`);
  else if (to === "completed") push("session_completed", "info", result?.summary ?? "terminée");
  else if (to === "failed") push("session_failed", "error", error?.message ?? "échec");
  else if (to === "blocked") push("session_blocked", "warning", "session bloquée");
  else if (to === "timed_out") push("session_timed_out", "warning", "session expirée");
  else if (to === "cancelled") push("session_cancelled", "warning", "session annulée");
  else if (to === "queued" && (session.status === "failed" || session.status === "timed_out" || session.status === "blocked")) {
    push("session_retried", "info", "nouvelle tentative planifiée");
  }

  return { session: next, events };
}

// ---------------------------------------------------------------------------
// Heartbeat et santé
// ---------------------------------------------------------------------------

export function heartbeatAge(session: OrchestratorSession, now: number): number | null {
  if (session.lastHeartbeatAt === null) return null;
  return Math.max(0, now - session.lastHeartbeatAt);
}

export type SessionHealthName =
  | "active"
  | "stalled"
  | "pending"
  | "blocked"
  | "failed"
  | "timed_out"
  | "completed"
  | "cancelled";

export type SessionHealth = {
  health: SessionHealthName;
  ageMs: number | null;
  stalled: boolean;
  requiresAttention: boolean;
};

/**
 * Une session sans heartbeat récent est `stalled` — jamais `failed` sans
 * politique explicite. L'inactivité reste un signal, pas un verdict.
 */
export function assessSession(
  session: OrchestratorSession,
  options: { now: number; staleAfterMs: number },
): SessionHealth {
  const ageMs = heartbeatAge(session, options.now);
  if (session.status === "running") {
    const reference = ageMs ?? Math.max(0, options.now - session.updatedAt);
    const stalled = reference >= options.staleAfterMs;
    return { health: stalled ? "stalled" : "active", ageMs, stalled, requiresAttention: stalled };
  }
  if (session.status === "failed") return { health: "failed", ageMs, stalled: false, requiresAttention: true };
  if (session.status === "timed_out") return { health: "timed_out", ageMs, stalled: false, requiresAttention: true };
  if (session.status === "blocked") return { health: "blocked", ageMs, stalled: false, requiresAttention: true };
  if (session.status === "completed") return { health: "completed", ageMs, stalled: false, requiresAttention: false };
  if (session.status === "cancelled") return { health: "cancelled", ageMs, stalled: false, requiresAttention: false };
  return { health: "pending", ageMs, stalled: false, requiresAttention: false };
}

// ---------------------------------------------------------------------------
// Snapshot
// ---------------------------------------------------------------------------

export type SessionSnapshot = {
  schemaVersion: 1;
  savedAt: number;
  sessions: OrchestratorSession[];
};

export function serializeSnapshot(snapshot: SessionSnapshot): string {
  return JSON.stringify(snapshot);
}

export function parseSessionSnapshot(raw: string): SessionSnapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new SessionSnapshotError("snapshot JSON invalide");
  }
  const checked = validateSnapshot(parsed);
  if (!checked.ok) throw new SessionSnapshotError(checked.reason);
  return checked.snapshot;
}

export type SnapshotValidation =
  | { ok: true; snapshot: SessionSnapshot }
  | { ok: false; reason: string };

export function validateSnapshot(raw: unknown): SnapshotValidation {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ok: false, reason: "snapshot non objet" };
  }
  const candidate = raw as Record<string, unknown>;
  if (candidate.schemaVersion !== 1) return { ok: false, reason: "schemaVersion non supportée" };
  if (!isFiniteNumber(candidate.savedAt)) return { ok: false, reason: "savedAt invalide" };
  if (!Array.isArray(candidate.sessions)) return { ok: false, reason: "sessions manquantes" };

  const sessions: OrchestratorSession[] = [];
  const ids = new Set<string>();
  const keys = new Set<string>();
  for (const entry of candidate.sessions) {
    if (typeof entry !== "object" || entry === null) return { ok: false, reason: "session non objet" };
    const session = entry as OrchestratorSession;
    const issues = validateSession(session);
    if (issues.length > 0) return { ok: false, reason: `session invalide: ${issues.join("; ")}` };
    if (ids.has(session.sessionId)) return { ok: false, reason: `session dupliquée: ${session.sessionId}` };
    const key = delegationKey(session);
    if (keys.has(key)) return { ok: false, reason: `délégation dupliquée: ${key}` };
    ids.add(session.sessionId);
    keys.add(key);
    sessions.push(cloneSession(session));
  }
  return { ok: true, snapshot: { schemaVersion: 1, savedAt: candidate.savedAt, sessions } };
}

// ---------------------------------------------------------------------------
// Store en mémoire (non durable)
// ---------------------------------------------------------------------------

export type SessionStoreOptions = {
  now?: () => number;
};

export type SessionStore = {
  create(input: CreateSessionInput): CreateSessionResult;
  get(sessionId: string): OrchestratorSession | null;
  list(filter?: SessionFilter): OrchestratorSession[];
  update(sessionId: string, patch: SessionPatch): OrchestratorSession | null;
  remove(sessionId: string): boolean;
  transition(sessionId: string, to: SessionStatus, context?: TransitionContext): TransitionResult;
  heartbeat(sessionId: string, at?: number): HeartbeatResult;
  retry(sessionId: string): RetryResult;
  planRecovery(options: { now: number; staleAfterMs: number }): SessionRecoveryAction[];
  snapshot(): SessionSnapshot;
  restore(raw: unknown): RestoreResult;
  purge(options: { olderThanMs: number; now?: number }): PurgeResult;
};

export type SessionFilter = {
  status?: SessionStatus;
  agent?: AgentId;
  missionId?: string;
  correlationId?: string;
};

export type SessionPatch = {
  taskTitle?: string;
  required?: boolean;
  maxAttempts?: number;
};

export type CreateSessionResult =
  | { ok: true; session: OrchestratorSession; events: SessionEvent[] }
  | { ok: false; code: "duplicate" | "invalid"; reason: string; events: SessionEvent[] };

export type TransitionResult =
  | { ok: true; session: OrchestratorSession; events: SessionEvent[] }
  | { ok: false; code: "not_found" | "invalid_transition" | "invalid_result"; reason: string; events: SessionEvent[] };

export type HeartbeatResult =
  | { ok: true; session: OrchestratorSession; ageMs: number; events: SessionEvent[] }
  | {
      ok: false;
      code: "not_found" | "inactive" | "invalid_timestamp" | "future_timestamp" | "backwards";
      reason: string;
      events: SessionEvent[];
    };

export type RetryResult =
  | { ok: true; session: OrchestratorSession; events: SessionEvent[] }
  | {
      ok: false;
      code:
        | "not_found"
        | "not_retryable"
        | "max_attempts"
        | "non_recoverable"
        | "cancelled"
        | "completed"
        | "invalid_transition";
      reason: string;
      events: SessionEvent[];
    };

export type RestoreResult =
  | { ok: true; restored: number; events: SessionEvent[] }
  | { ok: false; code: "invalid_snapshot"; reason: string; events: SessionEvent[] };

export type PurgeResult = {
  removed: string[];
  events: SessionEvent[];
};

export type SessionRecoveryAction = {
  sessionId: string;
  action: "retry" | "escalate" | "abandon";
  reason: string;
};

/**
 * Store isolé : chaque instance possède sa Map, aucun tableau partagé.
 * La persistance durable n'est pas fournie (snapshot à brancher externalement).
 */
export function createSessionStore(options: SessionStoreOptions = {}): SessionStore {
  const now = options.now ?? Date.now;
  const sessions = new Map<string, OrchestratorSession>();

  const findByKey = (key: string): OrchestratorSession | null => {
    for (const session of sessions.values()) {
      if (delegationKey(session) === key) return session;
    }
    return null;
  };

  function create(input: CreateSessionInput): CreateSessionResult {
    const at = input.createdAt ?? now();
    const session = buildSession(input, at);
    const issues = validateSession(session);
    if (issues.length > 0) return { ok: false, code: "invalid", reason: issues.join("; "), events: [] };
    if (sessions.has(session.sessionId)) {
      const duplicate = sessions.get(session.sessionId);
      return {
        ok: false,
        code: "duplicate",
        reason: `sessionId déjà utilisé: ${session.sessionId}`,
        events: duplicate === undefined ? [] : [event("duplicate_prevented", session, at, "warning", `sessionId dupliqué: ${session.sessionId}`)],
      };
    }
    const existing = findByKey(delegationKey(session));
    if (existing !== null) {
      return {
        ok: false,
        code: "duplicate",
        reason: `délégation déjà enregistrée: ${delegationKey(session)}`,
        events: [event("duplicate_prevented", session, at, "warning", `délégation dupliquée: ${existing.sessionId}`)],
      };
    }
    sessions.set(session.sessionId, session);
    return { ok: true, session: cloneSession(session), events: [event("session_created", session, at, "info", `${session.agent} (${session.taskKind})`)] };
  }

  function get(sessionId: string): OrchestratorSession | null {
    const session = sessions.get(sessionId);
    return session === undefined ? null : cloneSession(session);
  }

  function list(filter: SessionFilter = {}): OrchestratorSession[] {
    return [...sessions.values()]
      .filter((session) => {
        if (filter.status !== undefined && session.status !== filter.status) return false;
        if (filter.agent !== undefined && session.agent !== filter.agent) return false;
        if (filter.missionId !== undefined && session.missionId !== filter.missionId) return false;
        if (filter.correlationId !== undefined && session.correlationId !== filter.correlationId) return false;
        return true;
      })
      .map(cloneSession);
  }

  function update(sessionId: string, patch: SessionPatch): OrchestratorSession | null {
    const session = sessions.get(sessionId);
    if (session === undefined || isTerminal(session.status)) return null;
    const next: OrchestratorSession = { ...session };
    if (patch.taskTitle !== undefined) {
      if (!isNonEmptyString(patch.taskTitle)) return null;
      next.taskTitle = patch.taskTitle.trim();
    }
    if (patch.required !== undefined) next.required = patch.required;
    if (patch.maxAttempts !== undefined) {
      if (!Number.isInteger(patch.maxAttempts) || patch.maxAttempts < 1) return null;
      if (patch.maxAttempts < session.attempts) return null;
      next.maxAttempts = patch.maxAttempts;
    }
    next.updatedAt = Math.max(session.updatedAt, now());
    sessions.set(sessionId, next);
    return cloneSession(next);
  }

  function remove(sessionId: string): boolean {
    const session = sessions.get(sessionId);
    if (session === undefined || !isTerminal(session.status)) return false;
    sessions.delete(sessionId);
    return true;
  }

  function transition(sessionId: string, to: SessionStatus, context: TransitionContext = {}): TransitionResult {
    const session = sessions.get(sessionId);
    if (session === undefined) return { ok: false, code: "not_found", reason: "session inconnue", events: [] };
    try {
      const outcome = transitionSession(session, to, { ...context, at: context.at ?? now() });
      sessions.set(sessionId, cloneSession(outcome.session));
      return { ok: true, session: cloneSession(outcome.session), events: outcome.events };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const code = message.includes("résultat") || message.includes("résumé") ? "invalid_result" : "invalid_transition";
      return { ok: false, code, reason: message, events: [] };
    }
  }

  function heartbeat(sessionId: string, at?: number): HeartbeatResult {
    const session = sessions.get(sessionId);
    if (session === undefined) return { ok: false, code: "not_found", reason: "session inconnue", events: [] };
    if (session.status !== "running") {
      return { ok: false, code: "inactive", reason: `heartbeat refusé pour ${session.status}`, events: [] };
    }
    const stamp = at ?? now();
    if (!isFiniteNumber(stamp)) return { ok: false, code: "invalid_timestamp", reason: "horodatage invalide", events: [] };
    if (stamp > now()) return { ok: false, code: "future_timestamp", reason: "horodatage dans le futur", events: [] };
    if (stamp < session.createdAt) {
      return { ok: false, code: "invalid_timestamp", reason: "heartbeat antérieur à la création", events: [] };
    }
    if (session.lastHeartbeatAt !== null && stamp <= session.lastHeartbeatAt) {
      return { ok: false, code: "backwards", reason: "heartbeat non monotone", events: [] };
    }
    const next: OrchestratorSession = {
      ...session,
      lastHeartbeatAt: stamp,
      updatedAt: Math.max(session.updatedAt, stamp),
    };
    sessions.set(sessionId, next);
    const ageMs = Math.max(0, now() - stamp);
    return {
      ok: true,
      session: cloneSession(next),
      ageMs,
      events: [event("heartbeat_received", next, stamp, "info", `âge ${ageMs} ms`)],
    };
  }

  function retry(sessionId: string): RetryResult {
    const session = sessions.get(sessionId);
    if (session === undefined) return { ok: false, code: "not_found", reason: "session inconnue", events: [] };
    if (session.status === "cancelled") return { ok: false, code: "cancelled", reason: "session annulée: pas de reprise", events: [] };
    if (session.status === "completed") return { ok: false, code: "completed", reason: "session déjà terminée", events: [] };
    if (session.status !== "failed" && session.status !== "timed_out" && session.status !== "blocked") {
      return { ok: false, code: "not_retryable", reason: `statut non reprisable: ${session.status}`, events: [] };
    }
    if (session.attempts >= session.maxAttempts) {
      return { ok: false, code: "max_attempts", reason: `tentatives épuisées: ${session.attempts}/${session.maxAttempts}`, events: [] };
    }
    if (session.status !== "blocked" && (session.error === null || !session.error.recoverable)) {
      return { ok: false, code: "non_recoverable", reason: "erreur non récupérable ou inconnue", events: [] };
    }
    try {
      const at = Math.max(now(), session.updatedAt);
      const outcome = transitionSession(session, "queued", { at });
      sessions.set(sessionId, cloneSession(outcome.session));
      return { ok: true, session: cloneSession(outcome.session), events: outcome.events };
    } catch (error) {
      return { ok: false, code: "invalid_transition", reason: error instanceof Error ? error.message : String(error), events: [] };
    }
  }

  function planRecovery(options: { now: number; staleAfterMs: number }): SessionRecoveryAction[] {
    const actions: SessionRecoveryAction[] = [];
    for (const session of sessions.values()) {
      if (session.status === "failed" || session.status === "timed_out") {
        const recoverable = session.error?.recoverable === true;
        if (recoverable && session.attempts < session.maxAttempts) {
          actions.push({ sessionId: session.sessionId, action: "retry", reason: "erreur récupérable, tentatives restantes" });
        } else {
          actions.push({
            sessionId: session.sessionId,
            action: "escalate",
            reason: recoverable ? "tentatives épuisées" : "erreur non récupérable",
          });
        }
      } else if (session.status === "blocked") {
        actions.push({ sessionId: session.sessionId, action: "escalate", reason: "session bloquée: décision du coordinateur" });
      } else if (session.status === "running") {
        const health = assessSession(session, options);
        if (health.stalled) {
          actions.push({ sessionId: session.sessionId, action: "escalate", reason: "session potentiellement bloquée (heartbeat ancien)" });
        }
      }
    }
    return actions;
  }

  function snapshot(): SessionSnapshot {
    return {
      schemaVersion: 1,
      savedAt: now(),
      sessions: [...sessions.values()].map(cloneSession),
    };
  }

  function restore(raw: unknown): RestoreResult {
    const checked = validateSnapshot(raw);
    if (!checked.ok) {
      return { ok: false, code: "invalid_snapshot", reason: checked.reason, events: [] };
    }
    sessions.clear();
    for (const session of checked.snapshot.sessions) sessions.set(session.sessionId, cloneSession(session));
    const at = now();
    return {
      ok: true,
      restored: checked.snapshot.sessions.length,
      events: [
        {
          type: "snapshot_restored",
          at,
          agent: null,
          target: null,
          correlationId: null,
          severity: "info",
          detail: `${checked.snapshot.sessions.length} session(s) restaurée(s)`,
        },
      ],
    };
  }

  function purge(options: { olderThanMs: number; now?: number }): PurgeResult {
    const removed: string[] = [];
    if (!Number.isFinite(options.olderThanMs) || options.olderThanMs < 0) return { removed, events: [] };
    const at = options.now ?? now();
    const cutoff = at - options.olderThanMs;
    for (const [sessionId, session] of sessions) {
      if (!isTerminal(session.status)) continue;
      const reference = session.endedAt ?? session.updatedAt;
      if (reference <= cutoff) {
        sessions.delete(sessionId);
        removed.push(sessionId);
      }
    }
    return { removed, events: [] };
  }

  return {
    create,
    get,
    list,
    update,
    remove,
    transition,
    heartbeat,
    retry,
    planRecovery,
    snapshot,
    restore,
    purge,
  };
}

/** Convertit une session en `ChildTask` pour la coordination du policy engine. */
export function toChildTask(session: OrchestratorSession): ChildTask {
  const status =
    session.status === "completed"
      ? "done"
      : session.status === "failed"
        ? "failed"
        : session.status === "blocked"
          ? "blocked"
          : "running";
  return {
    childId: session.sessionId,
    parent: session.parent,
    agent: session.agent,
    taskKind: session.taskKind,
    status,
    required: session.required,
    correlationId: session.correlationId,
    updatedAt: session.updatedAt,
  };
}

/**
 * Format d'audit consommable par `audit-aggregator.ts` (`ts`, `tool`, `verdict`,
 * `sessionId`). Aucune écriture JSONL ici.
 */
export function toSessionAuditRecord(session: SessionEvent, sessionId?: string): Record<string, unknown> {
  // Une session bloquée (dont un stall) n'est pas un succès : elle doit être
  // comptée comme échec par l'agrégateur, pas comme « PASS WITH FIXES ».
  const verdict =
    session.type === "session_blocked" || session.severity === "error"
      ? "BLOCK"
      : session.severity === "warning"
        ? "PASS WITH FIXES"
        : "PASS";
  return {
    ts: new Date(session.at).toISOString(),
    tool: "medical_agent_session",
    verdict,
    actor: session.agent,
    sessionId: sessionId ?? session.correlationId,
    event: session.type,
    detail: session.detail,
  };
}
