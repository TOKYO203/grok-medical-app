/**
 * Orchestrateur de référence — assemblage pur des noyaux DSH Medical Studio.
 *
 * Flux : routage → politique de délégation → création de session → adaptateur
 * d'exécution (injecté) → transitions de session → agrégation d'audit.
 *
 * Aucun agent réel, aucune API DSH, aucune persistance durable : l'adaptateur
 * d'exécution est factice et fourni par l'appelant. Les invariants sont portés
 * par les modules réutilisés (policy, session state, audit).
 */
import type { Priority, RiskLevel } from "./mission-types.ts";
import type {
  AgentId,
  AgentRegistry,
  AgentTaskKind,
  DelegationDecision,
  DelegationPolicy,
  RoutingDecision,
} from "./agent-orchestrator-policy.ts";
import {
  DEFAULT_DELEGATION_POLICY,
  EMPTY_DELEGATION_STATE,
  defaultRegistry,
  evaluateDelegation,
  makeCorrelationId,
  routeTask,
} from "./agent-orchestrator-policy.ts";
import type {
  OrchestratorSession,
  SessionEvent,
  SessionStatus,
  SessionStore,
} from "./orchestrator-session-state.ts";
import {
  assessSession,
  createSessionStore,
  toSessionAuditRecord,
} from "./orchestrator-session-state.ts";
import { analyzeAudit, type AuditAnalysis } from "./audit-aggregator.ts";

export type ExecutionRequest = {
  sessionId: string;
  missionId: string;
  correlationId: string;
  agent: AgentId;
  taskKind: AgentTaskKind;
  attempt: number;
};

/** Résultat simulé d'une exécution. Aucun lancement réel n'est effectué. */
export type ExecutionOutcome =
  | { status: "success"; detail?: string; evidence?: string | null }
  | { status: "failed"; detail: string; recoverable: boolean; code?: string }
  | { status: "refused"; detail: string }
  | { status: "unavailable"; detail: string }
  | { status: "timed_out"; detail: string }
  | { status: "stalled"; detail?: string };

export type ExecutionAdapter = {
  execute(request: ExecutionRequest, signal?: AbortSignal): Promise<ExecutionOutcome>;
};

/** Adaptateur scénarisé : le résultat dépend de l'ordre des tentatives. */
export function createScriptedAdapter(outcomes: readonly ExecutionOutcome[]): ExecutionAdapter {
  const script: ExecutionOutcome[] =
    outcomes.length > 0
      ? outcomes.slice()
      : [{ status: "failed", detail: "aucun résultat scripté", recoverable: false }];
  let index = 0;
  return {
    async execute(): Promise<ExecutionOutcome> {
      const outcome = script[Math.min(index, script.length - 1)];
      index += 1;
      return outcome;
    },
  };
}

export type ReferenceRunInput = {
  missionId: string;
  taskKind: AgentTaskKind;
  priority: Priority;
  risk: RiskLevel;
  requiredCapabilities?: readonly string[];
  dependenciesReady?: boolean;
  taskTitle?: string;
  /** Parent délégant ; seul le hub est autorisé au premier niveau. */
  parent?: AgentId;
  policy?: DelegationPolicy;
  registry?: AgentRegistry;
  sessionStore?: SessionStore;
  now?: () => number;
  maxAttempts?: number;
  staleAfterMs?: number;
  correlationId?: string;
  adapter: ExecutionAdapter;
};

export type ReferenceOutcome = "completed" | "escalated" | "denied" | "duplicate" | "failed";

export type ReferenceRunResult = {
  outcome: ReferenceOutcome;
  ok: boolean;
  reason: string;
  routing: RoutingDecision;
  delegation: DelegationDecision | null;
  sessionId: string | null;
  sessionStatus: SessionStatus | null;
  session: OrchestratorSession | null;
  attempts: number;
  audit: AuditAnalysis;
  events: SessionEvent[];
};

function summarize(
  parts: {
    outcome: ReferenceOutcome;
    reason: string;
    routing: RoutingDecision;
    delegation: DelegationDecision | null;
    session: OrchestratorSession | null;
    events: SessionEvent[];
  },
  now: () => number,
): ReferenceRunResult {
  const sessionId = parts.session?.sessionId ?? null;
  const records = parts.events.map((event) => toSessionAuditRecord(event, sessionId ?? undefined));
  const audit = analyzeAudit(records, { generatedAt: now() });
  return {
    outcome: parts.outcome,
    ok: parts.outcome === "completed",
    reason: parts.reason,
    routing: parts.routing,
    delegation: parts.delegation,
    sessionId,
    sessionStatus: parts.session?.status ?? null,
    session: parts.session,
    attempts: parts.session?.attempts ?? 0,
    audit,
    events: parts.events,
  };
}

/**
 * Exécute un scénario de référence complet. Déterministe : l'horloge et
 * l'adaptateur sont injectés ; aucune I/O.
 */
export async function runReferenceTask(input: ReferenceRunInput): Promise<ReferenceRunResult> {
  const now = input.now ?? Date.now;
  const registry = input.registry ?? defaultRegistry();
  const policy = input.policy ?? DEFAULT_DELEGATION_POLICY;
  const parent: AgentId = input.parent ?? "hub";

  const routing = routeTask(
    {
      taskKind: input.taskKind,
      priority: input.priority,
      risk: input.risk,
      requiredCapabilities: input.requiredCapabilities,
      dependenciesReady: input.dependenciesReady,
    },
    registry,
  );
  if (routing.decision === "escalate" || routing.agent === null) {
    return summarize(
      {
        outcome: "escalated",
        reason: `routage escaladé: ${routing.reason}`,
        routing,
        delegation: null,
        session: null,
        events: [],
      },
      now,
    );
  }

  const target = routing.agent;
  const correlationId =
    input.correlationId ??
    makeCorrelationId({ from: parent, to: target, taskKind: input.taskKind });
  const delegation = evaluateDelegation(
    {
      from: parent,
      to: target,
      taskKind: input.taskKind,
      requiredCapabilities: input.requiredCapabilities,
      correlationId,
    },
    policy,
    registry,
    EMPTY_DELEGATION_STATE,
    { at: now() },
  );
  if (delegation.decision === "escalate") {
    return summarize(
      {
        outcome: "escalated",
        reason: `délégation escaladée: ${delegation.reason}`,
        routing,
        delegation,
        session: null,
        events: [],
      },
      now,
    );
  }
  if (delegation.decision === "deny") {
    return summarize(
      {
        outcome: "denied",
        reason: `délégation refusée: ${delegation.reason}`,
        routing,
        delegation,
        session: null,
        events: [],
      },
      now,
    );
  }

  const store = input.sessionStore ?? createSessionStore({ now });
  const created = store.create({
    missionId: input.missionId,
    correlationId,
    parent,
    agent: target,
    taskKind: input.taskKind,
    taskTitle: input.taskTitle,
    maxAttempts: input.maxAttempts ?? 2,
    createdAt: now(),
  });
  if (!created.ok) {
    return summarize(
      {
        outcome: created.code === "duplicate" ? "duplicate" : "failed",
        reason: created.reason,
        routing,
        delegation,
        session: null,
        events: created.events,
      },
      now,
    );
  }

  const sessionId = created.session.sessionId;
  const events: SessionEvent[] = [...created.events];

  function finish(
    outcome: ReferenceOutcome,
    reason: string,
    session: OrchestratorSession | null,
  ): ReferenceRunResult {
    return summarize({ outcome, reason, routing, delegation, session, events }, now);
  }

  function stored(): OrchestratorSession | null {
    return store.get(sessionId);
  }

  const queued = store.transition(sessionId, "queued", { at: now() });
  if (!queued.ok) return finish("failed", `session non démarrable: ${queued.reason}`, stored());
  events.push(...queued.events);

  const maxAttempts = created.session.maxAttempts;

  for (;;) {
    const started = store.transition(sessionId, "running", { at: now() });
    if (!started.ok) {
      return finish("failed", `démarrage refusé: ${started.reason}`, stored());
    }
    events.push(...started.events);
    const attempt = started.session.attempts;

    let outcome: ExecutionOutcome;
    try {
      outcome = await input.adapter.execute(
        {
          sessionId,
          missionId: input.missionId,
          correlationId,
          agent: target,
          taskKind: input.taskKind,
          attempt,
        },
        undefined,
      );
    } catch (error) {
      outcome = {
        status: "failed",
        detail: error instanceof Error ? error.message : String(error),
        recoverable: false,
      };
    }

    if (outcome.status === "success") {
      const done = store.transition(sessionId, "completed", {
        at: now(),
        result: {
          ok: true,
          summary: outcome.detail ?? "exécution simulée réussie",
          evidence: outcome.evidence ?? null,
        },
      });
      if (!done.ok) return finish("failed", `complétion refusée: ${done.reason}`, stored());
      events.push(...done.events);
      return finish("completed", done.session.result?.summary ?? "terminé", done.session);
    }

    if (outcome.status === "stalled") {
      const current = stored();
      if (current === null) return finish("failed", "session disparue", null);
      const health = assessSession(current, {
        now: now(),
        staleAfterMs: input.staleAfterMs ?? 60_000,
      });
      const blocked = store.transition(sessionId, "blocked", {
        at: now(),
        error: {
          code: "STALLED",
          message: outcome.detail ?? "heartbeat ancien",
          recoverable: true,
        },
      });
      if (blocked.ok) events.push(...blocked.events);
      return finish(
        "escalated",
        health.stalled
          ? "session potentiellement bloquée (heartbeat ancien) — escalade"
          : "exécution bloquée signalée par l'adaptateur — escalade",
        stored(),
      );
    }

    if (outcome.status === "refused") {
      const failed = store.transition(sessionId, "failed", {
        at: now(),
        error: { code: "REFUSED", message: outcome.detail, recoverable: false },
      });
      if (!failed.ok) return finish("failed", failed.reason, stored());
      events.push(...failed.events);
      return finish("escalated", `refus de permission: ${outcome.detail}`, failed.session);
    }

    if (outcome.status === "unavailable") {
      const failed = store.transition(sessionId, "failed", {
        at: now(),
        error: { code: "UNAVAILABLE", message: outcome.detail, recoverable: false },
      });
      if (!failed.ok) return finish("failed", failed.reason, stored());
      events.push(...failed.events);
      return finish("escalated", `agent indisponible: ${outcome.detail}`, failed.session);
    }

    if (outcome.status === "timed_out") {
      const timedOut = store.transition(sessionId, "timed_out", {
        at: now(),
        error: { code: "TIMEOUT", message: outcome.detail, recoverable: true },
      });
      if (!timedOut.ok) return finish("failed", timedOut.reason, stored());
      events.push(...timedOut.events);
      if (timedOut.session.attempts >= maxAttempts) {
        return finish("escalated", "délai dépassé, tentatives épuisées", timedOut.session);
      }
      const retried = store.retry(sessionId);
      if (!retried.ok) return finish("escalated", `reprise refusée: ${retried.reason}`, stored());
      events.push(...retried.events);
      continue;
    }

    const failed = store.transition(sessionId, "failed", {
      at: now(),
      error: {
        code: outcome.code ?? "FAILED",
        message: outcome.detail,
        recoverable: outcome.recoverable,
      },
    });
    if (!failed.ok) return finish("failed", failed.reason, stored());
    events.push(...failed.events);

    if (!outcome.recoverable || failed.session.attempts >= maxAttempts) {
      return finish(
        "escalated",
        outcome.recoverable ? "tentatives épuisées — escalade" : `échec fatal: ${outcome.detail}`,
        failed.session,
      );
    }
    const retried = store.retry(sessionId);
    if (!retried.ok) return finish("escalated", `reprise refusée: ${retried.reason}`, stored());
    events.push(...retried.events);
  }
}
