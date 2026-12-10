import {
  CARDIO_MIN_QUESTIONS,
  fullySeenDecks,
  uniqueQuestionsSeen,
  type DeckLike,
} from "./badge-rules.ts";
import type { BadgeId } from "@/content/badges";
import type { DeckProgress } from "@/core/types";

/**
 * Badges progressifs — Mission International, Session 1 (A07).
 *
 * `nextBadgeGoal` calcule le prochain objectif atteignable (« Encore 3 cas… »)
 * à partir des MÊMES signaux que `unlockBadges` (src/state/store.ts) : une
 * seule source de vérité pour les seuils, aucune divergence possible entre
 * l'obtention réelle d'un badge et sa progression affichée.
 *
 * L4-4 — les comptages viennent de src/lib/gamification/badge-rules.ts :
 * questions UNIQUES vues, modules ENTIÈREMENT parcourus, précision cardio
 * mesurée sur un minimum de questions. Ce module ne recalcule rien à sa façon.
 *
 * Les badges sans seuil comptable (examen blanc réussi à 70 %) n'exposent pas
 * d'objectif chiffré : ils restent « À débloquer » sans message de progression.
 */

export type BadgeProgressSignals = {
  badges: BadgeId[];
  streak: number;
  reviewsSucceeded: number;
  casesCompleted: number;
  diagnosticsCompleted: number;
  importedDecks: number;
  progress: Record<string, DeckProgress>;
  /**
   * Catalogue pour juger « module entièrement vu » : sans la liste des questions
   * d'un deck, aucune condition de complétude n'est calculable.
   */
  decks: readonly DeckLike[];
};

export type BadgeGoal = {
  id: BadgeId;
  remaining: number;
  unit: string;
  /** Message de motivation affiché, ex. « Encore 3 cas… ». */
  hint: string;
};

export function badgeGoals(signals: BadgeProgressSignals): BadgeGoal[] {
  const earned = new Set(signals.badges);
  const goals: BadgeGoal[] = [];

  const push = (id: BadgeId, remaining: number, unit: string, unitPlural?: string) => {
    const left = Math.max(0, Math.ceil(remaining));
    if (earned.has(id) || left <= 0) return;
    const unitText = left > 1 && unitPlural ? unitPlural : unit;
    goals.push({ id, remaining: left, unit: unitText, hint: `Encore ${left} ${unitText}…` });
  };

  const answered = uniqueQuestionsSeen(signals.progress);
  push("firstStep", 1 - answered, "question", "questions");
  push("streak7", 7 - signals.streak, "jour de série", "jours de série");
  push("q100", 100 - answered, "question", "questions");
  push("firstCase", 1 - signals.casesCompleted, "cas");
  push("diagnostic", 1 - signals.diagnosticsCompleted, "démarche");
  push("reviewer", 20 - signals.reviewsSucceeded, "révision", "révisions");
  push("modules5", 5 - fullySeenDecks(signals.decks, signals.progress), "module", "modules");
  push("firstImport", 1 - signals.importedDecks, "deck importé");
  const tropicalSeen = Object.keys(signals.progress.tropical?.seen ?? {}).length;
  push("tropical", 6 - tropicalSeen, "question de médecine tropicale", "questions de médecine tropicale");
  const cardioSeen = Object.keys(signals.progress.cardio?.seen ?? {}).length;
  if (cardioSeen < CARDIO_MIN_QUESTIONS) {
    push(
      "cardio90",
      CARDIO_MIN_QUESTIONS - cardioSeen,
      "question de cardiologie",
      "questions de cardiologie",
    );
  }

  goals.sort((a, b) => a.remaining - b.remaining);
  return goals;
}

/** Prochain objectif, le plus proche du déblocage. */
export function nextBadgeGoal(signals: BadgeProgressSignals): BadgeGoal | null {
  return badgeGoals(signals)[0] ?? null;
}
