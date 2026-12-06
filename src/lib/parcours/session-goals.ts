import type { ParcoursPlan } from "./plan.ts";

/**
 * Objectifs de séance — logique pure, sans dépendance React.
 *
 * Deux natures d'état, volontairement séparées :
 *  - la disponibilité d'une tâche est DÉRIVÉE de l'état réel (prochaine étape
 *    accessible, questions dues, cas accessible) ;
 *  - la coche personnelle est un choix local explicite, daté, remis à zéro le
 *    lendemain. Elle ne coche JAMAIS une étape pédagogique : les coches
 *    d'étape restent réservées à `deckProgressPct` / `completedLessons`.
 */

export const SESSION_GOALS_STORAGE_KEY = "optimus.sessionGoals.v1";

export const SESSION_GOAL_IDS = ["current-step", "review", "case"] as const;
export type SessionGoalId = (typeof SESSION_GOAL_IDS)[number];

export type SessionGoal = {
  id: SessionGoalId;
  title: string;
  detail: string;
};

export type AccessibleCase = { id: string; title: string };

export type BuildSessionGoalsInput = {
  plan: ParcoursPlan | null;
  /** Nombre de questions réellement dues (spaced repetition). */
  dueCount: number;
  /** Premier cas clinique accessible et non terminé, ou `null`. */
  accessibleCase: AccessibleCase | null;
};

/** Construit au maximum trois objectifs dont l'action est réellement disponible. */
export function buildSessionGoals({
  plan,
  dueCount,
  accessibleCase,
}: BuildSessionGoalsInput): SessionGoal[] {
  const goals: SessionGoal[] = [];
  const step = plan?.nextStep;

  if (plan && step && !plan.isComplete && step.state !== "locked") {
    goals.push({
      id: "current-step",
      title: "Terminer l'étape en cours",
      detail: `${step.label} · ${step.title}`,
    });
  }

  if (dueCount > 0) {
    goals.push({
      id: "review",
      title: "Faire une courte session de révision",
      detail: `${dueCount} question${dueCount > 1 ? "s" : ""} à revoir aujourd'hui`,
    });
  }

  if (accessibleCase) {
    goals.push({
      id: "case",
      title: "Avancer dans un cas clinique",
      detail: accessibleCase.title,
    });
  }

  return goals.slice(0, 3);
}

function isSessionGoalId(value: unknown): value is SessionGoalId {
  return typeof value === "string" && (SESSION_GOAL_IDS as readonly string[]).includes(value);
}

/**
 * Lit les objectifs personnels stockés sur l'appareil.
 * Toute valeur d'un autre jour est ignorée — c'est la remise à zéro.
 */
export function parsePersonalObjectives(raw: string | null, today: string): SessionGoalId[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as { day?: unknown; ids?: unknown };
    if (parsed.day !== today || !Array.isArray(parsed.ids)) return [];
    return [...new Set(parsed.ids.filter(isSessionGoalId))];
  } catch {
    return [];
  }
}

/** Sérialise le choix du jour. La date est la clé de remise à zéro. */
export function serializePersonalObjectives(ids: SessionGoalId[], today: string): string {
  return JSON.stringify({ day: today, ids: [...new Set(ids)] });
}

/** Ajoute ou retire un objectif personnel, sans toucher aux autres. */
export function togglePersonalObjective(
  ids: SessionGoalId[],
  id: SessionGoalId,
): SessionGoalId[] {
  return ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id];
}
