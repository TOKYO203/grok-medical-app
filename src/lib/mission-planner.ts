/**
 * Mission Planner — décomposition déterministe d'une demande en tâches.
 *
 * Aucune inférence « magique » : les règles sont lisibles et testables.
 * - L'objectif est découpé sur des séparateurs explicites (`;`, ` et `, ` puis `).
 * - Le risque est déduit de mots-clés (paiement, auth, secret, données…).
 * - Le graphe est validé (dépendances existantes, pas de cycle) avant retour.
 */
import type {
  MissionPlan,
  MissionRequest,
  MissionTask,
  Priority,
  RiskLevel,
  TaskKind,
} from "./mission-types.ts";

export class MissionPlanError extends Error {
  readonly code = "mission_plan";

  constructor(message: string) {
    super(message);
    this.name = "MissionPlanError";
  }
}

const HIGH_RISK = /paiement|payment|auth|connexion|secret|clé|key|données|donnees|migration|rgpd|suppression/i;
const MEDIUM_RISK = /build|typecheck|test|route|api|sécurité|securite|performance|refactor/i;

export function classifyRisk(objective: string): RiskLevel {
  if (HIGH_RISK.test(objective)) return "high";
  if (MEDIUM_RISK.test(objective)) return "medium";
  return "low";
}

export function decomposeObjective(objective: string, maxItems = 5): string[] {
  const parts = objective
    .split(/\s+et\s+|;\s*|\s+puis\s+|\n+/i)
    .map((part) => part.trim().replace(/[.;,]+$/, "").trim())
    .filter((part) => part.length > 0);
  const unique: string[] = [];
  for (const part of parts) {
    if (!unique.includes(part)) unique.push(part);
    if (unique.length >= maxItems) break;
  }
  if (unique.length === 0) {
    throw new MissionPlanError("objectif vide");
  }
  return unique;
}

export type PlanOptions = {
  now?: () => number;
  idFactory?: () => string;
};

function makeId(index: number): string {
  return `t${index + 1}`;
}

function priorityFor(kind: TaskKind, index: number, risk: RiskLevel): Priority {
  if (kind === "verify") return "P0";
  if (kind === "analyze") return "P1";
  if (kind === "document") return "P3";
  if (risk === "high" && index === 0) return "P0";
  return index === 0 ? "P1" : "P2";
}

export function buildTasks(objective: string, risk: RiskLevel, allowedTools: string[]): MissionTask[] {
  const items = decomposeObjective(objective);
  const tasks: MissionTask[] = [];
  const analyzeId = makeId(0);
  tasks.push({
    id: analyzeId,
    title: `Analyser l'objectif : ${objective}`,
    kind: "analyze",
    priority: priorityFor("analyze", 0, risk),
    risk,
    dependsOn: [],
    successCriteria: ["contraintes et dépendances identifiées"],
    allowedTools: allowedTools.slice(),
  });

  const implementIds: string[] = [];
  items.forEach((item, index) => {
    const id = makeId(tasks.length);
    implementIds.push(id);
    tasks.push({
      id,
      title: `Implémenter : ${item}`,
      kind: "implement",
      priority: priorityFor("implement", index, risk),
      risk,
      dependsOn: [analyzeId],
      successCriteria: [`livrable vérifiable pour « ${item} »`],
      allowedTools: allowedTools.slice(),
    });
  });

  const verifyId = makeId(tasks.length);
  tasks.push({
    id: verifyId,
    title: "Vérifier le résultat par l'outil autorisé",
    kind: "verify",
    priority: "P0",
    risk,
    dependsOn: implementIds.slice(),
    successCriteria: [
      "commande réellement exécutée et enregistrée",
      "résultat distingué : passed / failed / refused / not_verified",
    ],
    allowedTools: allowedTools.slice(),
  });

  tasks.push({
    id: makeId(tasks.length),
    title: "Documenter le résultat et les risques résiduels",
    kind: "document",
    priority: "P3",
    risk: "low",
    dependsOn: [verifyId],
    successCriteria: ["rapport produit avec tâches non terminées et limites"],
    allowedTools: [],
  });

  return tasks;
}

/** Tri topologique stable ; @throws MissionPlanError en cas de cycle. */
export function topologicalOrder(tasks: MissionTask[]): string[] {
  const byId = new Map<string, MissionTask>();
  for (const task of tasks) {
    if (byId.has(task.id)) throw new MissionPlanError(`id dupliqué: ${task.id}`);
    byId.set(task.id, task);
  }
  const indegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();
  for (const task of tasks) {
    indegree.set(task.id, task.dependsOn.length);
    for (const dep of task.dependsOn) {
      if (!byId.has(dep)) throw new MissionPlanError(`dépendance inconnue: ${task.id} -> ${dep}`);
      if (dep === task.id) throw new MissionPlanError(`auto-dépendance: ${task.id}`);
      const list = dependents.get(dep) ?? [];
      list.push(task.id);
      dependents.set(dep, list);
    }
  }
  const ready = tasks.filter((task) => (indegree.get(task.id) ?? 0) === 0).map((task) => task.id);
  const order: string[] = [];
  while (ready.length > 0) {
    const id = ready.shift();
    if (id === undefined) break;
    order.push(id);
    for (const next of dependents.get(id) ?? []) {
      const left = (indegree.get(next) ?? 0) - 1;
      indegree.set(next, left);
      if (left === 0) ready.push(next);
    }
  }
  if (order.length !== tasks.length) throw new MissionPlanError("cycle de dépendances détecté");
  return order;
}

export function validatePlan(plan: MissionPlan): void {
  if (plan.tasks.length === 0) throw new MissionPlanError("plan sans tâche");
  const order = topologicalOrder(plan.tasks);
  if (order.length !== plan.order.length) throw new MissionPlanError("ordre incomplet");
  for (let index = 0; index < order.length; index += 1) {
    if (order[index] !== plan.order[index]) throw new MissionPlanError("ordre topologique incohérent");
  }
  for (const task of plan.tasks) {
    if (task.successCriteria.length === 0) {
      throw new MissionPlanError(`critères de réussite manquants: ${task.id}`);
    }
  }
}

export function planMission(request: MissionRequest, options: PlanOptions = {}): MissionPlan {
  const objective = request.objective.trim();
  if (objective.length === 0) throw new MissionPlanError("objectif vide");
  const risk = classifyRisk(objective);
  const constraints = (request.constraints ?? []).map((value) => value.trim()).filter((value) => value.length > 0);
  const allowedTools = Array.from(new Set(request.allowedTools ?? []));
  const now = options.now ?? Date.now;
  const missionId = options.idFactory ? options.idFactory() : `mission-${now()}-${Math.random().toString(36).slice(2, 8)}`;
  const tasks = buildTasks(objective, risk, allowedTools);
  const plan: MissionPlan = {
    missionId,
    objective,
    constraints,
    risk,
    criteria: [
      "toutes les tâches du plan sont terminées ou explicitement non terminées",
      "chaque validation indique passed, failed, refused ou not_verified",
      "aucune commande interdite n'a été tentée",
    ],
    tasks,
    order: topologicalOrder(tasks),
  };
  validatePlan(plan);
  return plan;
}
