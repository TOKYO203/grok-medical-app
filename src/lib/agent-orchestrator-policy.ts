/**
 * Multi-Agent Orchestrator Policy — noyau décisionnel pur.
 *
 * Ne lance aucun agent, n'appelle aucune API DSH, ne lit/écrit aucun fichier.
 * Il produit des décisions `allow` / `deny` / `escalate` explicables, des
 * événements d'audit structurés et des règles de coordination.
 *
 * Fail-closed : une donnée de sécurité manquante (registre vide, politique
 * invalide, cible inconnue, capacité absente) produit un refus, jamais un
 * `allow` par défaut.
 *
 * Le registre distingue ce qui est *déclaré* de ce qui est *exécutable* :
 * `available` (preset DSH réellement outillé), `configured_only` (preset prompt
 * sans outil dédié), `absent` (aucun preset). Router ne signifie pas exécuter.
 */
import type { Priority, RiskLevel } from "./mission-types.ts";

export type AgentId =
  | "hub"
  | "developer"
  | "content"
  | "qa"
  | "project_manager"
  | "business"
  | "git_manager"
  | "release_manager"
  | "security";

export type AgentAvailability = "available" | "configured_only" | "absent";

export type AgentTaskKind =
  | "delegation"
  | "typescript_fix"
  | "medical_content"
  | "content_review"
  | "planning"
  | "business_analysis"
  | "git_operation"
  | "release_preparation"
  | "security_audit"
  | "unknown";

export type AgentDescriptor = {
  id: AgentId;
  name: string;
  role: string;
  capabilities: readonly string[];
  accepts: readonly AgentTaskKind[];
  canDelegateTo: readonly AgentId[];
  availability: AgentAvailability;
  trust: "high" | "medium" | "low";
  maxChildren: number;
  maxDepth: number;
};

export type AgentRegistry = {
  byId: ReadonlyMap<AgentId, AgentDescriptor>;
  list: readonly AgentDescriptor[];
};

export class PolicyConfigError extends Error {
  readonly code = "policy_config";

  constructor(message: string) {
    super(message);
    this.name = "PolicyConfigError";
  }
}

export const TASK_CAPABILITIES: Record<AgentTaskKind, readonly string[]> = {
  delegation: ["coordination", "delegation"],
  typescript_fix: ["code.edit", "typecheck"],
  medical_content: ["content.write", "medical.review.prepare"],
  content_review: ["content.review", "publish.gate"],
  planning: ["backlog.planning", "prioritization"],
  business_analysis: ["market.analysis"],
  git_operation: ["git.branch", "git.commit"],
  release_preparation: ["release.checklist"],
  security_audit: ["security.audit"],
  unknown: [],
};

/**
 * Registre par défaut : reflet du Medical Studio installé (8 presets) plus le
 * rôle `security`, déclaré mais **absent** de DSH. Les presets PM/Business/
 * Git/Release sont `configured_only` : prompts sans outils dédiés.
 */
export const DEFAULT_AGENTS: readonly AgentDescriptor[] = [
  {
    id: "hub",
    name: "Hub médical",
    role: "coordinateur",
    capabilities: ["coordination", "delegation"],
    accepts: ["delegation"],
    canDelegateTo: ["content", "qa", "developer", "project_manager", "business", "git_manager", "release_manager", "security"],
    availability: "available",
    trust: "high",
    maxChildren: 3,
    maxDepth: 2,
  },
  {
    id: "developer",
    name: "Grok Medical Dev",
    role: "développement",
    capabilities: ["code.edit", "typecheck", "read.repo"],
    accepts: ["typescript_fix"],
    canDelegateTo: [],
    availability: "available",
    trust: "high",
    maxChildren: 0,
    maxDepth: 0,
  },
  {
    id: "content",
    name: "Atelier contenu",
    role: "contenu médical",
    capabilities: ["content.write", "medical.review.prepare"],
    accepts: ["medical_content"],
    canDelegateTo: [],
    availability: "available",
    trust: "medium",
    maxChildren: 0,
    maxDepth: 0,
  },
  {
    id: "qa",
    name: "QA médicale",
    role: "contrôle qualité",
    capabilities: ["content.review", "publish.gate"],
    accepts: ["content_review"],
    canDelegateTo: [],
    availability: "available",
    trust: "high",
    maxChildren: 0,
    maxDepth: 0,
  },
  {
    id: "project_manager",
    name: "Projet médical",
    role: "planification",
    capabilities: ["backlog.planning", "prioritization"],
    accepts: ["planning"],
    canDelegateTo: [],
    availability: "configured_only",
    trust: "medium",
    maxChildren: 0,
    maxDepth: 0,
  },
  {
    id: "business",
    name: "Business médical",
    role: "analyse métier",
    capabilities: ["market.analysis"],
    accepts: ["business_analysis"],
    canDelegateTo: [],
    availability: "configured_only",
    trust: "medium",
    maxChildren: 0,
    maxDepth: 0,
  },
  {
    id: "git_manager",
    name: "Git médical",
    role: "revue de diffs",
    capabilities: ["git.branch", "git.commit"],
    accepts: ["git_operation"],
    canDelegateTo: [],
    availability: "configured_only",
    trust: "medium",
    maxChildren: 0,
    maxDepth: 0,
  },
  {
    id: "release_manager",
    name: "Release médicale",
    role: "préparation de release",
    capabilities: ["release.checklist"],
    accepts: ["release_preparation"],
    canDelegateTo: [],
    availability: "configured_only",
    trust: "medium",
    maxChildren: 0,
    maxDepth: 0,
  },
  {
    id: "security",
    name: "Security",
    role: "audit de sécurité",
    capabilities: ["security.audit"],
    accepts: ["security_audit"],
    canDelegateTo: [],
    availability: "absent",
    trust: "low",
    maxChildren: 0,
    maxDepth: 0,
  },
];

export function createRegistry(agents: readonly AgentDescriptor[]): AgentRegistry {
  const byId = new Map<AgentId, AgentDescriptor>();
  for (const agent of agents) {
    if (byId.has(agent.id)) throw new PolicyConfigError(`agent dupliqué: ${agent.id}`);
    if (!Number.isInteger(agent.maxChildren) || agent.maxChildren < 0) {
      throw new PolicyConfigError(`maxChildren invalide: ${agent.id}`);
    }
    if (!Number.isInteger(agent.maxDepth) || agent.maxDepth < 0) {
      throw new PolicyConfigError(`maxDepth invalide: ${agent.id}`);
    }
    byId.set(agent.id, agent);
  }
  return { byId, list: agents.slice() };
}

export function defaultRegistry(): AgentRegistry {
  return createRegistry(DEFAULT_AGENTS);
}

export type DelegationPolicy = {
  maxChildrenPerParent: number;
  maxDepth: number;
  globalAgentBudget: number;
  missionAgentBudget: number;
  allowRecursiveDelegation: boolean;
  /** Restriction supplémentaire ; `null` = seules les permissions du registre comptent. */
  allowedTargets: readonly AgentId[] | null;
  coordinator: AgentId;
};

export const DEFAULT_DELEGATION_POLICY: DelegationPolicy = {
  maxChildrenPerParent: 3,
  maxDepth: 2,
  globalAgentBudget: 4,
  missionAgentBudget: 4,
  allowRecursiveDelegation: false,
  allowedTargets: null,
  coordinator: "hub",
};

export function validatePolicy(policy: DelegationPolicy): string[] {
  const issues: string[] = [];
  const positive = (value: number, field: string) => {
    if (!Number.isInteger(value) || value < 1) issues.push(`${field} doit être un entier ≥ 1`);
  };
  positive(policy.maxChildrenPerParent, "maxChildrenPerParent");
  positive(policy.maxDepth, "maxDepth");
  positive(policy.globalAgentBudget, "globalAgentBudget");
  positive(policy.missionAgentBudget, "missionAgentBudget");
  if (policy.coordinator !== "hub") issues.push("seul le rôle hub peut coordonner");
  return issues;
}

// ---------------------------------------------------------------------------
// Routage
// ---------------------------------------------------------------------------

export type RoutingRequest = {
  taskKind: AgentTaskKind;
  priority: Priority;
  risk: RiskLevel;
  requiredCapabilities?: readonly string[];
  dependenciesReady?: boolean;
};

export type RoutingCandidate = {
  agent: AgentId;
  score: number;
  reason: string;
};

export type RoutingDecision = {
  decision: "route" | "escalate";
  agent: AgentId | null;
  reason: string;
  confidence: "high" | "medium" | "low";
  candidates: RoutingCandidate[];
};

const TRUST_SCORE: Record<AgentDescriptor["trust"], number> = { high: 2, medium: 1, low: 0 };

function covers(agent: AgentDescriptor, capabilities: readonly string[]): boolean {
  return capabilities.every((capability) => agent.capabilities.includes(capability));
}

/**
 * Routage déterministe. Escalade si : type inconnu, dépendances non prêtes,
 * risque élevé, aucun agent exécutable, ou ambiguïté (ex æquo strict).
 */
export function routeTask(
  request: RoutingRequest,
  registry: AgentRegistry = defaultRegistry(),
): RoutingDecision {
  const escalate = (reason: string, confidence: RoutingDecision["confidence"], candidates: RoutingCandidate[] = []): RoutingDecision => ({
    decision: "escalate",
    agent: null,
    reason,
    confidence,
    candidates,
  });

  if (request.taskKind === "unknown") return escalate("type de tâche inconnu", "high");
  if (request.dependenciesReady === false) {
    return escalate("dépendances non satisfaites : ne pas router une tâche bloquée", "high");
  }
  if (request.risk === "high") {
    return escalate("risque élevé : décision humaine requise", "high");
  }

  const required = request.requiredCapabilities ?? TASK_CAPABILITIES[request.taskKind];
  const candidates: RoutingCandidate[] = [];
  for (const agent of registry.list) {
    if (agent.availability !== "available") continue;
    if (!agent.accepts.includes(request.taskKind)) continue;
    if (!covers(agent, required)) continue;
    let score = 10 + TRUST_SCORE[agent.trust];
    if (request.priority === "P0" && agent.trust === "high") score += 1;
    candidates.push({
      agent: agent.id,
      score,
      reason: `${agent.name} accepte ${request.taskKind} et couvre ${required.join(", ") || "aucune capacité requise"}`,
    });
  }

  if (candidates.length === 0) {
    const declared = registry.list.some((agent) => agent.accepts.includes(request.taskKind));
    return escalate(
      declared
        ? "agent déclaré mais aucune capacité exécutable pour cette tâche"
        : "aucun agent ne prend en charge ce type de tâche",
      "high",
    );
  }

  candidates.sort((a, b) => b.score - a.score || (a.agent < b.agent ? -1 : a.agent > b.agent ? 1 : 0));
  const top = candidates[0];
  const second = candidates[1];
  if (second !== undefined && second.score === top.score) {
    return escalate(
      `ambiguïté : ${top.agent} et ${second.agent} à égalité (${top.score})`,
      "medium",
      candidates,
    );
  }
  return {
    decision: "route",
    agent: top.agent,
    reason: top.reason,
    confidence: request.risk === "low" ? "high" : "medium",
    candidates,
  };
}

// ---------------------------------------------------------------------------
// Délégation
// ---------------------------------------------------------------------------

export type DelegationRequest = {
  from: AgentId;
  to: AgentId;
  taskKind: AgentTaskKind;
  requiredCapabilities?: readonly string[];
  correlationId?: string;
};

export type PendingDelegation = {
  from: AgentId;
  to: AgentId;
  taskKind: AgentTaskKind;
  correlationId: string;
};

export type DelegationState = {
  /** Profondeur courante du demandeur (0 = coordinateur). */
  depth: number;
  /** Agents actifs au total (tous parents). */
  activeAgents: number;
  /** Agents actifs dans la mission courante. */
  missionAgents: number;
  childrenByParent: Partial<Record<AgentId, number>>;
  /** Chaîne de délégation déjà parcourue (détection de cycle/récursion). */
  chain: AgentId[];
  pending: PendingDelegation[];
};

export const EMPTY_DELEGATION_STATE: DelegationState = {
  depth: 0,
  activeAgents: 0,
  missionAgents: 0,
  childrenByParent: {},
  chain: [],
  pending: [],
};

export type OrchestratorEventType =
  | "delegation_requested"
  | "delegation_allowed"
  | "delegation_denied"
  | "delegation_escalated"
  | "child_completed"
  | "child_failed"
  | "budget_exceeded"
  | "cycle_detected";

export type OrchestratorEvent = {
  type: OrchestratorEventType;
  at: number;
  agent: AgentId | null;
  target: AgentId | null;
  correlationId: string | null;
  severity: "info" | "warning" | "error";
  detail: string;
};

export type DelegationDecision = {
  decision: "allow" | "deny" | "escalate";
  reason: string;
  target: AgentId | null;
  permissionsVerified: string[];
  remainingBudget: { global: number; mission: number };
  depth: number;
  warnings: string[];
  correlationId: string | null;
  events: OrchestratorEvent[];
};

const DECISION_EVENT: Record<DelegationDecision["decision"], OrchestratorEventType> = {
  allow: "delegation_allowed",
  deny: "delegation_denied",
  escalate: "delegation_escalated",
};

/** FNV-1a 32 bits : identifiant de corrélation déterministe, sans crypto. */
export function stableHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

export function makeCorrelationId(request: DelegationRequest): string {
  if (request.correlationId !== undefined && request.correlationId.trim() !== "") {
    return request.correlationId.trim();
  }
  return `corr-${request.from}-${request.to}-${stableHash(`${request.from}|${request.to}|${request.taskKind}`)}`;
}

/**
 * Évalue une délégation. Fail-closed : refus si la politique, le registre ou
 * une permission indispensable est invalide/manquant.
 */
export function evaluateDelegation(
  request: DelegationRequest,
  policy: DelegationPolicy = DEFAULT_DELEGATION_POLICY,
  registry: AgentRegistry = defaultRegistry(),
  state: DelegationState = EMPTY_DELEGATION_STATE,
  options: { at?: number } = {},
): DelegationDecision {
  const at = options.at ?? 0;
  const correlationId = makeCorrelationId(request);
  const events: OrchestratorEvent[] = [
    {
      type: "delegation_requested",
      at,
      agent: request.from,
      target: request.to,
      correlationId,
      severity: "info",
      detail: `${request.from} -> ${request.to} (${request.taskKind})`,
    },
  ];

  const finish = (
    decision: DelegationDecision["decision"],
    reason: string,
    extra: Partial<DelegationDecision> = {},
    extraEvent: OrchestratorEventType | null = null,
  ): DelegationDecision => {
    if (extraEvent !== null) {
      events.push({
        type: extraEvent,
        at,
        agent: request.from,
        target: request.to,
        correlationId,
        severity: decision === "allow" ? "info" : decision === "escalate" ? "warning" : "error",
        detail: reason,
      });
    }
    events.push({
      type: DECISION_EVENT[decision],
      at,
      agent: request.from,
      target: request.to,
      correlationId,
      severity: decision === "allow" ? "info" : decision === "escalate" ? "warning" : "error",
      detail: reason,
    });
    const depth = state.depth + 1;
    return {
      decision,
      reason,
      target: request.to,
      permissionsVerified: [],
      remainingBudget: {
        global: Math.max(0, policy.globalAgentBudget - state.activeAgents),
        mission: Math.max(0, policy.missionAgentBudget - state.missionAgents),
      },
      depth,
      warnings: [],
      correlationId,
      events,
      ...extra,
    };
  };

  const policyIssues = validatePolicy(policy);
  if (policyIssues.length > 0) return finish("deny", `politique invalide: ${policyIssues.join("; ")}`);

  if (registry.list.length === 0) return finish("deny", "registre vide : refus par défaut");
  const source = registry.byId.get(request.from);
  if (source === undefined) return finish("deny", `agent source inconnu: ${request.from}`);
  const coordinator = registry.byId.get(policy.coordinator);
  if (coordinator === undefined) return finish("deny", `coordinateur absent du registre: ${policy.coordinator}`);
  const target = registry.byId.get(request.to);
  if (target === undefined) return finish("deny", `cible inconnue: ${request.to}`);

  // Niveau 0 : seul le coordinateur peut déléguer.
  if (state.chain.length === 0 && request.from !== policy.coordinator) {
    return finish("deny", `seul ${policy.coordinator} peut déléguer au premier niveau`);
  }

  const capabilities = request.requiredCapabilities ?? TASK_CAPABILITIES[request.taskKind];
  const permissions = [`source:${source.id}`, `target:${target.id}`, `capacités:${capabilities.join(",") || "aucune"}`];

  if (target.availability !== "available") {
    return finish(
      "escalate",
      `cible non exécutable (${target.availability}) : choisir une autre cible ou remonter au coordinateur`,
      { permissionsVerified: permissions },
    );
  }
  if (!target.accepts.includes(request.taskKind)) {
    return finish("deny", `${target.id} n'accepte pas ${request.taskKind}`, { permissionsVerified: permissions });
  }
  if (!covers(target, capabilities)) {
    return finish("deny", `${target.id} ne couvre pas les capacités: ${capabilities.join(", ")}`, {
      permissionsVerified: permissions,
    });
  }
  if (!source.canDelegateTo.includes(request.to)) {
    return finish("deny", `${source.id} n'a pas la permission de déléguer à ${request.to}`, {
      permissionsVerified: permissions,
    });
  }
  if (!coordinator.canDelegateTo.includes(request.to)) {
    return finish("deny", `${policy.coordinator} ne peut pas déléguer à ${request.to} : permission du coordinateur dépassée`, {
      permissionsVerified: permissions,
    });
  }
  if (policy.allowedTargets !== null && !policy.allowedTargets.includes(request.to)) {
    return finish("deny", `${request.to} hors liste blanche de la politique`, { permissionsVerified: permissions });
  }

  if (request.to === request.from || state.chain.includes(request.to)) {
    return finish("deny", `cycle de délégation: ${[...state.chain, request.to].join(" -> ")}`, {
      permissionsVerified: permissions,
    }, "cycle_detected");
  }
  if (state.chain.length > 0 && !policy.allowRecursiveDelegation) {
    return finish("deny", "délégation récursive interdite par la politique", { permissionsVerified: permissions });
  }

  const newDepth = state.depth + 1;
  const effectiveDepth = Math.min(policy.maxDepth, source.maxDepth);
  if (newDepth > effectiveDepth) {
    return finish("deny", `profondeur ${newDepth} > maximum ${effectiveDepth}`, { permissionsVerified: permissions });
  }

  const maxChildren = Math.min(policy.maxChildrenPerParent, source.maxChildren);
  const currentChildren = state.childrenByParent[request.from] ?? 0;
  if (currentChildren >= maxChildren) {
    return finish("deny", `budget d'enfants dépassé pour ${request.from}: ${currentChildren}/${maxChildren}`, {
      permissionsVerified: permissions,
    }, "budget_exceeded");
  }

  if (state.activeAgents + 1 > policy.globalAgentBudget) {
    return finish("deny", `budget global d'agents dépassé: ${state.activeAgents}/${policy.globalAgentBudget}`, {
      permissionsVerified: permissions,
    }, "budget_exceeded");
  }
  if (state.missionAgents + 1 > policy.missionAgentBudget) {
    return finish("deny", `budget de la mission dépassé: ${state.missionAgents}/${policy.missionAgentBudget}`, {
      permissionsVerified: permissions,
    }, "budget_exceeded");
  }

  const duplicate = state.pending.some(
    (entry) =>
      entry.from === request.from &&
      entry.to === request.to &&
      entry.taskKind === request.taskKind &&
      entry.correlationId === correlationId,
  );
  if (duplicate) {
    return finish("deny", "délégation déjà en attente pour cette corrélation", {
      permissionsVerified: permissions,
    });
  }

  return finish(
    "allow",
    `${request.from} -> ${request.to} autorisé (${request.taskKind})`,
    {
      permissionsVerified: permissions,
      remainingBudget: {
        global: Math.max(0, policy.globalAgentBudget - state.activeAgents - 1),
        mission: Math.max(0, policy.missionAgentBudget - state.missionAgents - 1),
      },
      warnings: request.correlationId === undefined ? ["corrélation dérivée déterministe (aucun identifiant fourni)"] : [],
    },
  );
}

// ---------------------------------------------------------------------------
// Coordination
// ---------------------------------------------------------------------------

export type ChildTaskStatus = "running" | "done" | "failed" | "blocked";

export type ChildTask = {
  childId: string;
  parent: AgentId;
  agent: AgentId;
  taskKind: AgentTaskKind;
  status: ChildTaskStatus;
  required: boolean;
  correlationId: string;
  updatedAt: number;
};

export type MissionCompletionCheck = {
  canComplete: boolean;
  blockers: string[];
  failedRequired: string[];
  runningRequired: string[];
};

/** Une mission ne peut pas être déclarée terminée si un enfant obligatoire n'est pas `done`. */
export function checkMissionCompletion(children: readonly ChildTask[]): MissionCompletionCheck {
  const failedRequired: string[] = [];
  const runningRequired: string[] = [];
  const blockers: string[] = [];
  for (const child of children) {
    if (!child.required) continue;
    if (child.status === "failed" || child.status === "blocked") {
      failedRequired.push(child.childId);
      blockers.push(`enfant requis ${child.childId} en échec/blocage`);
    } else if (child.status === "running") {
      runningRequired.push(child.childId);
      blockers.push(`enfant requis ${child.childId} encore en cours`);
    }
  }
  return { canComplete: blockers.length === 0, blockers, failedRequired, runningRequired };
}

export function summarizeChildren(children: readonly ChildTask[]): Record<ChildTaskStatus, number> {
  const summary: Record<ChildTaskStatus, number> = { running: 0, done: 0, failed: 0, blocked: 0 };
  for (const child of children) summary[child.status] += 1;
  return summary;
}

/** Enfants sans progression au-delà du seuil — à remonter au coordinateur. */
export function stalledChildren(
  children: readonly ChildTask[],
  options: { now: number; staleAfterMs: number },
): ChildTask[] {
  return children.filter(
    (child) =>
      child.status === "running" && options.now - child.updatedAt >= options.staleAfterMs,
  );
}

export type RecoveryAction = {
  childId: string;
  action: "retry" | "escalate" | "wait";
  reason: string;
};

/**
 * Stratégie de reprise explicite : un enfant requis en échec est retenté
 * (tentatives bornées côté appelant), un blocage remonte au coordinateur, une
 * exécution en cours s'attend. Les enfants non requis sont ignorés.
 */
export function planRecovery(children: readonly ChildTask[]): RecoveryAction[] {
  const actions: RecoveryAction[] = [];
  for (const child of children) {
    if (!child.required) continue;
    if (child.status === "failed") {
      actions.push({ childId: child.childId, action: "retry", reason: "échec d'enfant requis: relance bornée" });
    } else if (child.status === "blocked") {
      actions.push({ childId: child.childId, action: "escalate", reason: "blocage: décision du coordinateur requise" });
    } else if (child.status === "running") {
      actions.push({ childId: child.childId, action: "wait", reason: "exécution en cours" });
    }
  }
  return actions;
}

/** Événement d'enfant terminé/échoué, pour traçabilité. */
export function childEvent(
  child: ChildTask,
  at: number,
): OrchestratorEvent {
  const failed = child.status === "failed" || child.status === "blocked";
  return {
    type: failed ? "child_failed" : "child_completed",
    at,
    agent: child.agent,
    target: null,
    correlationId: child.correlationId,
    severity: failed ? "error" : "info",
    detail: `enfant ${child.childId} (${child.agent}) ${child.status}`,
  };
}

// ---------------------------------------------------------------------------
// Audit
// ---------------------------------------------------------------------------

/**
 * Convertit un événement d'orchestration au format attendu par l'Audit Engine
 * (`ts`, `tool`, `verdict`, `sessionId`). Aucun fichier n'est écrit ici.
 */
export function toAuditRecord(event: OrchestratorEvent): Record<string, unknown> {
  const verdict = event.severity === "error" ? "BLOCK" : event.severity === "warning" ? "PASS WITH FIXES" : "PASS";
  return {
    ts: new Date(event.at).toISOString(),
    tool: "medical_agent_orchestrator",
    verdict,
    actor: event.agent,
    target: event.target,
    sessionId: event.correlationId,
    event: event.type,
    detail: event.detail,
  };
}
