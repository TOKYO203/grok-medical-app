/**
 * Medical Project Manager — noyau backlog déterministe.
 *
 * Module pur (aucune dépendance DSH, DOM ou horloge implicite) : il vit dans le
 * dépôt Grok Medical App sous `src/lib/` et **n'est pas un plugin DSH intégré**.
 * Il fournit les règles que le preset `medical-pm` ne fait aujourd'hui que
 * décrire en prompt : tâches typées, priorisation explicable, dépendances,
 * transitions contrôlées et preuve de réalisation obligatoire.
 *
 * Vocabulaire de priorité aligné sur le reste du dépôt (`P0`–`P3`), sans
 * importer le Mission Engine : les deux noyaux restent indépendants.
 */

export type PmPriority = "P0" | "P1" | "P2" | "P3";

export type PmStatus =
  | "backlog"
  | "ready"
  | "in_progress"
  | "review"
  | "done"
  | "blocked"
  | "cancelled";

export type PmRisk = "low" | "medium" | "high";

export type PmEvidenceKind = "test" | "command" | "file" | "review" | "manual";

export type PmEvidence = {
  kind: PmEvidenceKind;
  /** Référence vérifiable : chemin, commande, identifiant de revue… */
  reference: string;
  at: number;
};

export type PmTask = {
  id: string;
  title: string;
  description: string;
  category: string;
  /** Valeur métier, entier 1–5. */
  value: number;
  /** Effort estimé en points, entier 1–13. */
  effort: number;
  risk: PmRisk;
  /** Urgence, entier 0–2 (0 = normale, 2 = immédiate). */
  urgency: number;
  priority: PmPriority;
  status: PmStatus;
  dependsOn: string[];
  createdAt: number;
  updatedAt: number;
  evidence: PmEvidence | null;
  /** Décision humaine explicite : force P0, tracée dans la tâche. */
  critical: boolean;
};

export type PmIssue = {
  code: string;
  field: string;
  message: string;
  taskId?: string;
};

export type PmBacklogReport = {
  ok: boolean;
  issues: PmIssue[];
  duplicates: string[];
  missingDependencies: Array<{ taskId: string; dependencyId: string }>;
  cycles: string[][];
};

export type PmTransitionContext = {
  at?: number;
  evidence?: PmEvidence;
};

export type PmWorkPlan = {
  ok: boolean;
  problems: PmIssue[];
  /** Ordre conseillé : dépendances d'abord, puis priorité. */
  ordered: PmTask[];
  /** Statut backlog/ready et dépendances toutes `done`. */
  executable: PmTask[];
  /** Tâches non terminales dont au moins une dépendance n'est pas `done`. */
  blocked: Array<{ task: PmTask; missing: string[] }>;
  unresolvedDependencies: Array<{ taskId: string; dependencyId: string }>;
  cycles: string[][];
  nextActions: PmTask[];
};

export const PM_TRANSITIONS: Record<PmStatus, PmStatus[]> = {
  backlog: ["ready", "cancelled"],
  ready: ["in_progress", "blocked", "backlog", "cancelled"],
  in_progress: ["review", "blocked", "cancelled"],
  review: ["done", "in_progress", "blocked", "cancelled"],
  blocked: ["ready", "backlog", "cancelled"],
  done: [],
  cancelled: [],
};

export const PM_STATUSES: readonly PmStatus[] = [
  "backlog",
  "ready",
  "in_progress",
  "review",
  "done",
  "blocked",
  "cancelled",
];

export const PM_PRIORITIES: readonly PmPriority[] = ["P0", "P1", "P2", "P3"];

const PRIORITY_RANK: Record<PmPriority, number> = { P0: 0, P1: 1, P2: 2, P3: 3 };
const RISK_PENALTY: Record<PmRisk, number> = { low: 0, medium: 1, high: 3 };

export class PmValidationError extends Error {
  readonly code = "pm_validation";
  readonly issues: PmIssue[];

  constructor(issues: PmIssue[]) {
    super(issues.map((issue) => `${issue.code}: ${issue.message}`).join("; ") || "validation PM");
    this.name = "PmValidationError";
    this.issues = issues;
  }
}

export class PmTransitionError extends Error {
  readonly code = "pm_transition";

  constructor(message: string) {
    super(message);
    this.name = "PmTransitionError";
  }
}

export class PmGraphError extends Error {
  readonly code = "pm_graph";

  constructor(message: string) {
    super(message);
    this.name = "PmGraphError";
  }
}

/**
 * Score de priorité, volontairement simple et explicable :
 *
 *   score = valeur × 2 − effort + urgence × 2 − pénalité(risque)
 *
 * valeur 1–5 vaut donc 2 à 10 points, effort 1–13 en coûte 1 à 13, l'urgence
 * pèse 0–4 et le risque retire 0, 1 ou 3. Seuils : ≥ 8 → P0, ≥ 3 → P1,
 * ≥ 0 → P2, sinon P3. `critical: true` force P0 hors formule (décision humaine).
 *
 * Limites : heuristique ordinale, pas un planning. Elle ignore la capacité de
 * l'équipe, les coûts monétaires, les échéances datées et l'incertitude ; elle
 * ne remplace ni une estimation ni l'arbitrage du fondateur.
 */
export function priorityScore(input: Pick<PmTask, "value" | "effort" | "risk" | "urgency">): number {
  return input.value * 2 - input.effort + input.urgency * 2 - RISK_PENALTY[input.risk];
}

export function computePriority(
  input: Pick<PmTask, "value" | "effort" | "risk" | "urgency" | "critical">,
): PmPriority {
  if (input.critical) return "P0";
  const score = priorityScore(input);
  if (score >= 8) return "P0";
  if (score >= 3) return "P1";
  if (score >= 0) return "P2";
  return "P3";
}

const EVIDENCE_KINDS: readonly PmEvidenceKind[] = ["test", "command", "file", "review", "manual"];

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

export function validateEvidence(evidence: unknown): PmIssue[] {
  if (evidence === null) return [{ code: "EVIDENCE_REQUIRED", field: "evidence", message: "preuve de réalisation manquante" }];
  if (typeof evidence !== "object") {
    return [{ code: "EVIDENCE_INVALID", field: "evidence", message: "preuve invalide" }];
  }
  const candidate = evidence as Record<string, unknown>;
  const issues: PmIssue[] = [];
  if (typeof candidate.kind !== "string" || !EVIDENCE_KINDS.includes(candidate.kind as PmEvidenceKind)) {
    issues.push({ code: "EVIDENCE_INVALID", field: "evidence.kind", message: "type de preuve inconnu" });
  }
  if (!isNonEmptyString(candidate.reference)) {
    issues.push({ code: "EVIDENCE_INVALID", field: "evidence.reference", message: "référence de preuve vide" });
  }
  if (!isFiniteNumber(candidate.at)) {
    issues.push({ code: "EVIDENCE_INVALID", field: "evidence.at", message: "date de preuve invalide" });
  }
  return issues;
}

export function validateTask(task: PmTask): PmIssue[] {
  const issues: PmIssue[] = [];
  const push = (code: string, field: string, message: string) => {
    issues.push({ code, field, message, taskId: task.id });
  };

  if (!isNonEmptyString(task.id) || /\s/.test(task.id)) push("ID_INVALID", "id", "identifiant vide ou espacé");
  if (!isNonEmptyString(task.title) || task.title.trim().length > 200) {
    push("TITLE_INVALID", "title", "titre vide ou trop long");
  }
  if (typeof task.description !== "string" || task.description.length > 2000) {
    push("DESCRIPTION_INVALID", "description", "description trop longue");
  }
  if (typeof task.category !== "string" || task.category.length > 64) {
    push("CATEGORY_INVALID", "category", "catégorie invalide");
  }
  if (!Number.isInteger(task.value) || task.value < 1 || task.value > 5) {
    push("VALUE_RANGE", "value", "valeur hors 1–5");
  }
  if (!Number.isInteger(task.effort) || task.effort < 1 || task.effort > 13) {
    push("EFFORT_RANGE", "effort", "effort hors 1–13");
  }
  if (!Object.hasOwn(RISK_PENALTY, task.risk)) push("RISK_INVALID", "risk", "risque inconnu");
  if (!Number.isInteger(task.urgency) || task.urgency < 0 || task.urgency > 2) {
    push("URGENCY_RANGE", "urgency", "urgence hors 0–2");
  }
  if (!PM_PRIORITIES.includes(task.priority)) push("PRIORITY_INVALID", "priority", "priorité inconnue");
  if (!PM_STATUSES.includes(task.status)) push("STATUS_INVALID", "status", "statut inconnu");
  if (!Array.isArray(task.dependsOn) || task.dependsOn.some((dep) => !isNonEmptyString(dep))) {
    push("DEPENDS_INVALID", "dependsOn", "dépendance invalide");
  } else if (new Set(task.dependsOn).size !== task.dependsOn.length) {
    push("DEPENDS_DUPLICATE", "dependsOn", "dépendance dupliquée");
  }
  if (!isFiniteNumber(task.createdAt) || task.createdAt < 0) push("DATE_INVALID", "createdAt", "date de création invalide");
  if (!isFiniteNumber(task.updatedAt) || task.updatedAt < 0) push("DATE_INVALID", "updatedAt", "date de mise à jour invalide");
  if (task.status === "done") issues.push(...validateEvidence(task.evidence).map((issue) => ({ ...issue, taskId: task.id })));
  return issues;
}

export type CreateTaskInput = {
  id: string;
  title: string;
  description?: string;
  category?: string;
  value: number;
  effort: number;
  risk?: PmRisk;
  urgency?: number;
  dependsOn?: string[];
  critical?: boolean;
  createdAt?: number;
};

/**
 * Construit une tâche valide. Lève `PmValidationError` si un champ est invalide.
 * La priorité est calculée, jamais fournie par l'appelant.
 */
export function createTask(input: CreateTaskInput): PmTask {
  const at = input.createdAt ?? Date.now();
  const risk: PmRisk = input.risk ?? "low";
  const base = {
    id: input.id,
    title: input.title,
    description: input.description ?? "",
    category: input.category ?? "general",
    value: input.value,
    effort: input.effort,
    risk,
    urgency: input.urgency ?? 0,
    critical: input.critical ?? false,
  };
  const task: PmTask = {
    ...base,
    priority: computePriority(base),
    status: "backlog",
    dependsOn: [...(input.dependsOn ?? [])],
    createdAt: at,
    updatedAt: at,
    evidence: null,
  };
  const issues = validateTask(task);
  if (issues.length > 0) throw new PmValidationError(issues);
  return task;
}

function byId(tasks: readonly PmTask[]): Map<string, PmTask> {
  const map = new Map<string, PmTask>();
  for (const task of tasks) map.set(task.id, task);
  return map;
}

export function findCycles(tasks: readonly PmTask[]): string[][] {
  const ids = new Set(tasks.map((task) => task.id));
  const edges = new Map<string, string[]>();
  for (const task of tasks) {
    edges.set(task.id, task.dependsOn.filter((dep) => ids.has(dep)));
  }
  const state = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  const cycles: string[][] = [];

  const visit = (id: string) => {
    const current = state.get(id) ?? 0;
    if (current === 1) {
      const start = stack.indexOf(id);
      cycles.push(stack.slice(start).concat(id));
      return;
    }
    if (current === 2) return;
    state.set(id, 1);
    stack.push(id);
    for (const next of edges.get(id) ?? []) visit(next);
    stack.pop();
    state.set(id, 2);
  };

  for (const task of tasks) visit(task.id);
  return cycles;
}

export function validateBacklog(tasks: readonly PmTask[]): PmBacklogReport {
  const issues: PmIssue[] = [];
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const task of tasks) {
    if (seen.has(task.id)) duplicates.add(task.id);
    seen.add(task.id);
    issues.push(...validateTask(task));
  }

  const known = byId(tasks);
  const missingDependencies: Array<{ taskId: string; dependencyId: string }> = [];
  for (const task of tasks) {
    for (const dependencyId of task.dependsOn) {
      if (!known.has(dependencyId)) missingDependencies.push({ taskId: task.id, dependencyId });
    }
    if (task.status === "ready" || task.status === "in_progress") {
      const unmet = task.dependsOn.filter((dep) => known.get(dep)?.status !== "done");
      if (unmet.length > 0) {
        issues.push({
          code: "DEPENDENCY_UNSATISFIED",
          field: "dependsOn",
          message: `tâche ${task.status} avec dépendances non terminées: ${unmet.join(", ")}`,
          taskId: task.id,
        });
      }
    }
  }

  const cycles = findCycles(tasks);
  for (const cycle of cycles) {
    issues.push({
      code: "DEPENDENCY_CYCLE",
      field: "dependsOn",
      message: `cycle de dépendances: ${cycle.join(" -> ")}`,
    });
  }

  return {
    ok: issues.length === 0 && duplicates.size === 0 && missingDependencies.length === 0 && cycles.length === 0,
    issues,
    duplicates: [...duplicates],
    missingDependencies,
    cycles,
  };
}

function compareTasks(a: PmTask, b: PmTask): number {
  if (a.priority !== b.priority) return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
  const scoreDiff = priorityScore(b) - priorityScore(a);
  if (scoreDiff !== 0) return scoreDiff;
  if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Tri par priorité puis score, sans modifier le tableau d'origine. */
export function sortByPriority(tasks: readonly PmTask[]): PmTask[] {
  return tasks.slice().sort(compareTasks);
}

/**
 * Ordre topologique : dépendances d'abord, puis priorité.
 * @throws PmGraphError si une dépendance est inconnue ou si un cycle existe.
 */
export function topologicalOrder(tasks: readonly PmTask[]): string[] {
  const known = byId(tasks);
  for (const task of tasks) {
    for (const dep of task.dependsOn) {
      if (!known.has(dep)) throw new PmGraphError(`dépendance inconnue: ${task.id} -> ${dep}`);
    }
  }
  if (findCycles(tasks).length > 0) throw new PmGraphError("cycle de dépendances détecté");

  const indegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();
  for (const task of tasks) {
    indegree.set(task.id, task.dependsOn.length);
    for (const dep of task.dependsOn) {
      const list = dependents.get(dep) ?? [];
      list.push(task.id);
      dependents.set(dep, list);
    }
  }

  const ready = sortByPriority(tasks.filter((task) => (indegree.get(task.id) ?? 0) === 0));
  const order: string[] = [];
  while (ready.length > 0) {
    const next = ready.shift();
    if (next === undefined) break;
    order.push(next.id);
    for (const dependent of dependents.get(next.id) ?? []) {
      const left = (indegree.get(dependent) ?? 0) - 1;
      indegree.set(dependent, left);
      if (left === 0) {
        const task = known.get(dependent);
        if (task !== undefined) ready.push(task);
      }
    }
    ready.sort(compareTasks);
  }
  if (order.length !== tasks.length) throw new PmGraphError("graphe incomplet après tri topologique");
  return order;
}

function dependenciesDone(task: PmTask, known: Map<string, PmTask>): string[] {
  return task.dependsOn.filter((dep) => known.get(dep)?.status !== "done");
}

/** Une tâche est exécutable si elle est ouverte et si toutes ses dépendances sont `done`. */
export function isExecutable(task: PmTask, tasks: readonly PmTask[]): boolean {
  if (task.status !== "backlog" && task.status !== "ready") return false;
  const known = byId(tasks);
  return task.dependsOn.every((dep) => known.get(dep)?.status === "done");
}

/**
 * Applique une transition de statut contrôlée. Une tâche ne passe à `done`
 * qu'avec une preuve structurée et des dépendances terminées. Le tableau
 * d'origine n'est pas modifié.
 *
 * @throws PmTransitionError si la transition, la preuve ou les dépendances sont invalides.
 */
export function transitionTask(
  task: PmTask,
  to: PmStatus,
  backlog: readonly PmTask[],
  context: PmTransitionContext = {},
): PmTask {
  if (!PM_STATUSES.includes(to)) throw new PmTransitionError(`statut inconnu: ${to}`);
  if (!PM_TRANSITIONS[task.status].includes(to)) {
    throw new PmTransitionError(`transition interdite: ${task.status} -> ${to}`);
  }

  const known = byId(backlog);
  if (to === "ready" || to === "in_progress" || to === "done") {
    const unmet = dependenciesDone(task, known);
    if (unmet.length > 0) {
      throw new PmTransitionError(`dépendances non terminées: ${unmet.join(", ")}`);
    }
  }

  let evidence = task.evidence;
  if (to === "done") {
    const issues = validateEvidence(context.evidence ?? null);
    if (issues.length > 0) throw new PmTransitionError(`preuve invalide: ${issues[0]?.message ?? "manquante"}`);
    evidence = context.evidence ?? null;
  }

  return {
    ...task,
    status: to,
    evidence,
    updatedAt: context.at ?? task.updatedAt,
  };
}

/** Plan de travail : ordre, tâches exécutables, blocages, prochaines actions. */
export function buildWorkPlan(tasks: readonly PmTask[]): PmWorkPlan {
  const report = validateBacklog(tasks);
  const known = byId(tasks);
  const open = tasks.filter((task) => task.status !== "done" && task.status !== "cancelled");

  const blocked: Array<{ task: PmTask; missing: string[] }> = [];
  for (const task of open) {
    const missing = task.dependsOn.filter((dep) => known.get(dep)?.status !== "done");
    if (missing.length > 0) blocked.push({ task, missing });
  }

  const executable = sortByPriority(open.filter((task) => isExecutable(task, tasks)));

  let ordered: PmTask[];
  try {
    ordered = topologicalOrder(tasks).map((id) => known.get(id)).filter((task): task is PmTask => task !== undefined);
  } catch {
    ordered = sortByPriority(tasks.filter((task) => !report.cycles.some((cycle) => cycle.includes(task.id))));
  }

  return {
    ok: report.ok,
    problems: report.issues,
    ordered,
    executable,
    blocked,
    unresolvedDependencies: report.missingDependencies,
    cycles: report.cycles,
    nextActions: executable.slice(0, 3),
  };
}
