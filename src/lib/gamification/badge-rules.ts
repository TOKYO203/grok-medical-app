/**
 * Règles de déblocage des badges (L4-4) — module PUR, sans import runtime.
 *
 * `unlockBadges` (src/state/store.ts) et `badgeGoals`
 * (src/lib/gamification/badge-progress.ts) doivent compter EXACTEMENT la même
 * chose : une question unique vue, un module entièrement parcouru, une précision
 * cardio mesurée sur un minimum de questions. Les seuils et les comptages sont
 * donc définis ici, une seule fois.
 */

export type SeenStatLike = { correct?: number; wrong?: number };

export type ProgressLike = Record<
  string,
  { seen: Record<string, SeenStatLike> } | undefined
>;

/**
 * Deck réduit à ce dont les règles ont besoin : son identifiant et la liste de
 * ses questions. Évite d'imposer le type `Deck` complet (et donc le catalogue).
 */
export type DeckLike = { id: string; questions: readonly { id: string }[] };

/**
 * Questions UNIQUES vues — pas la somme des `repetitions` : reparcourir dix fois
 * la même carte ne rapproche pas du badge « Centurion ».
 */
export function uniqueQuestionsSeen(progress: ProgressLike | null | undefined): number {
  if (!progress) return 0;
  let total = 0;
  for (const deckProgress of Object.values(progress)) {
    if (!deckProgress || !deckProgress.seen) continue;
    total += Object.keys(deckProgress.seen).length;
  }
  return total;
}

/**
 * Nom historique du compteur de questions UNIQUES vues.
 *
 * `unlockBadges` (src/state/store.ts) et `badgeGoals`
 * (src/lib/gamification/badge-progress.ts) partagent ce signal sous le nom
 * `countAnswered` (politique produit A07) : c'est un alias strict de
 * `uniqueQuestionsSeen`, jamais un second comptage. Les deux noms désignent
 * exactement la même mesure, donc les seuils affichés et les badges réellement
 * débloqués ne peuvent pas diverger.
 */
export const countAnswered: (progress: ProgressLike | null | undefined) => number =
  uniqueQuestionsSeen;

/**
 * Nombre de decks ENTIÈREMENT vus : toutes leurs questions ont au moins une
 * réponse enregistrée. Un deck sans question (deck importé chiffré, contenu
 * absent) ne peut jamais compter comme parcouru.
 */
export function fullySeenDecks(
  decks: readonly DeckLike[] | null | undefined,
  progress: ProgressLike | null | undefined,
): number {
  if (!decks || !progress) return 0;
  const ids = new Set<string>();
  let total = 0;
  for (const deck of decks) {
    if (!deck || ids.has(deck.id)) continue;
    ids.add(deck.id);
    if (deck.questions.length === 0) continue;
    const seen = progress[deck.id]?.seen;
    if (!seen) continue;
    if (deck.questions.every((question) => Boolean(seen[question.id]))) total += 1;
  }
  return total;
}

/**
 * Seuil minimum de questions de cardiologie avant de mesurer la précision :
 * en dessous, un 1/1 ne doit pas valoir « 100 % de réussite ».
 */
export const CARDIO_MIN_QUESTIONS = 6;

/** Seuil de réussite cardio affiché par le badge « Cœur sûr ». */
export const CARDIO_PASS_RATIO = 0.9;

/**
 * Précision cardio (0–1) sur les questions déjà vues, ou `null` tant que le
 * minimum de questions n'est pas atteint — `null` = badge non évaluable, jamais
 * « réussi par défaut ».
 */
export function cardioAccuracy(
  seen: Record<string, SeenStatLike> | null | undefined,
  minimumQuestions: number = CARDIO_MIN_QUESTIONS,
): number | null {
  if (!seen) return null;
  const entries = Object.values(seen);
  if (entries.length < minimumQuestions) return null;
  let correct = 0;
  let attempts = 0;
  for (const stat of entries) {
    if (!stat) continue;
    correct += finiteOrZero(stat.correct);
    attempts += finiteOrZero(stat.correct) + finiteOrZero(stat.wrong);
  }
  if (attempts === 0) return null;
  return correct / attempts;
}

function finiteOrZero(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;
}
