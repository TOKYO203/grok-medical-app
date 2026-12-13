import { seededShuffle } from "../core/quiz-engine.ts";

/**
 * LOT 14 — « Défi du jour » : verrou quotidien, barème du bonus et tirage
 * déterministe.
 *
 * Module VOLONTAIREMENT PUR (aucun import React, store ou DOM) : la règle
 * « une tentative par jour local » et le barème du bonus sont testables sans
 * navigateur, et réutilisables côté route comme côté store. Il ne persiste rien
 * et ne crédite rien : le store applique ces décisions.
 *
 * BARÈME DOCUMENTÉ (D1 — à ne pas modifier sans mettre à jour les tests) :
 *  · 5 questions (`DAILY_CHALLENGE_QUESTIONS`) ;
 *  · 60 secondes (`DAILY_CHALLENGE_DURATION_SECONDS`) ;
 *  · bonus UNIQUE de +25 XP si score/total ≥ 60 % (soit 3/5), sinon 0 ;
 *  · une seule tentative par JOUR LOCAL : le verrou se lève à minuit local.
 *
 * Le bonus est versé par `completeDailyChallenge` (store) au plus une fois par
 * jour, et ne consomme AUCUNE question du quota gratuit : c'est un bonus
 * quotidien distinct, pas une session de révision déguisée (D2).
 */

/** Nombre de questions du défi. */
export const DAILY_CHALLENGE_QUESTIONS = 5;

/** Durée du défi, en secondes. */
export const DAILY_CHALLENGE_DURATION_SECONDS = 60;

/** Bonus XP unique accordé quand le seuil est atteint. */
export const DAILY_CHALLENGE_BONUS_XP = 25;

/** Seuil de réussite du bonus (60 % = 3 bonnes réponses sur 5). */
export const DAILY_CHALLENGE_PASS_RATIO = 0.6;

/** Forme persistée du défi dans le store (`dailyChallenge`). */
export type DailyChallengeState = {
  /** Jour LOCAL de la dernière tentative terminée (`YYYY-MM-DD`), ou null. */
  lastPlayed: string | null;
  /** Meilleur score jamais réalisé, en nombre de bonnes réponses. */
  bestScore: number;
};

/** Issue d'une tentative ; `credited: false` = déjà joué aujourd'hui. */
export type DailyChallengeOutcome = {
  credited: boolean;
  bonusXp: number;
};

/** Défaut persisté — fonction (et non constante) pour ne jamais partager l'objet. */
export function emptyDailyChallenge(): DailyChallengeState {
  return { lastPlayed: null, bestScore: 0 };
}

const DAY_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * Clé du JOUR LOCAL (`YYYY-MM-DD`) — même convention que `todayKey`
 * (src/lib/utils.ts), dupliquée ici pour garder le module sans import DOM.
 */
export function dailyChallengeDayKey(now: Date): string {
  const date = Number.isNaN(now.getTime()) ? new Date() : now;
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/**
 * Jour local porté par une trace persistée.
 *
 * Une date SEULE (`2026-12-12`) est lue comme un jour local, jamais comme un
 * instant UTC : `new Date("2026-12-12")` vaut minuit UTC et basculerait de jour
 * en fuseau négatif. Une valeur datée complète est convertie en jour local.
 */
function localDayKeyOf(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const match = DAY_KEY_PATTERN.exec(trimmed);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(year, month - 1, day);
    const isRealDate =
      date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
    return isRealDate ? dailyChallengeDayKey(date) : null;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return dailyChallengeDayKey(parsed);
}

/**
 * D1 — verrou quotidien. `true` = le défi peut être lancé aujourd'hui.
 *
 * Une trace illisible ou absente n'interdit jamais de jouer : on ne prive pas
 * l'utilisateur d'un défi parce qu'une valeur persistée est corrompue (le store
 * la réécrit de toute façon à la prochaine tentative).
 */
export function canPlayDailyChallenge(lastPlayedISO: string | null, now: Date): boolean {
  if (!lastPlayedISO) return true;
  const lastPlayedDay = localDayKeyOf(lastPlayedISO);
  if (lastPlayedDay === null) return true;
  return lastPlayedDay !== dailyChallengeDayKey(now);
}

/**
 * D1 — bonus XP du défi : +25 si `score/total ≥ 60 %`, sinon 0.
 * Un total nul ou un score non fini ne rapporte jamais de bonus.
 */
export function challengeBonus(score: number, total: number): number {
  if (!Number.isFinite(score) || !Number.isFinite(total)) return 0;
  const safeScore = Math.max(0, Math.floor(score));
  const safeTotal = Math.max(0, Math.floor(total));
  if (safeTotal <= 0) return 0;
  return safeScore / safeTotal >= DAILY_CHALLENGE_PASS_RATIO ? DAILY_CHALLENGE_BONUS_XP : 0;
}

/** Candidat du pool : un item de quiz (question + deck d'origine). */
export type DailyChallengeCandidate = {
  question: { id: string };
};

/**
 * D1 — sélection DÉTERMINISTE du défi.
 *
 * Le pool est d'abord dédoublonné puis trié par identifiant de question : la
 * sélection ne dépend donc ni de l'ordre d'arrivée des decks ni de leur
 * chargement. `seededShuffle` (graine = jour local) rend le tirage identique
 * après un rechargement — le défi du jour est le même pour tout le monde, toute
 * la journée.
 */
export function dailyChallengeQuestions<T extends DailyChallengeCandidate>(
  pool: readonly T[],
  limit: number = DAILY_CHALLENGE_QUESTIONS,
  seed: string,
): T[] {
  const unique = new Map<string, T>();
  for (const candidate of pool) {
    const id = candidate.question.id;
    if (!id || unique.has(id)) continue;
    unique.set(id, candidate);
  }
  const ordered = [...unique.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, candidate]) => candidate);
  const safeLimit = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 0;
  if (safeLimit === 0) return [];
  return seededShuffle(ordered, seed).slice(0, safeLimit);
}

/**
 * Revalidation de la forme persistée : une valeur absente ou malformée retombe
 * sur le défaut (jamais de verrou fantôme ni de bestScore négatif).
 */
export function normalizeDailyChallenge(value: unknown): DailyChallengeState {
  if (!value || typeof value !== "object") return emptyDailyChallenge();
  const stored = value as Partial<DailyChallengeState>;
  const lastPlayed =
    typeof stored.lastPlayed === "string" && stored.lastPlayed.trim()
      ? stored.lastPlayed.trim()
      : null;
  const bestScore =
    typeof stored.bestScore === "number" && Number.isFinite(stored.bestScore)
      ? Math.max(0, Math.floor(stored.bestScore))
      : 0;
  return { lastPlayed, bestScore };
}
