/**
 * Crédit XP — logique PURE (aucun React, aucun Zustand, aucun alias `@/`).
 *
 * Extraite du store pour être réutilisée par les boucles de motivation (Lot 13)
 * et testable sous `node --experimental-strip-types` sans charger l'application.
 * Les règles sont celles du store historique : total, compteur du jour (remis à
 * zéro par sa clé), semaine en cours (remise à zéro par sa clé) et série (via
 * `bumpStreak`). Les montants d'XP sont fournis par l'appelant et ne sont jamais
 * recalculés ici.
 *
 * `now` est un paramètre explicite (défaut : horloge courante) : les tests
 * peuvent fixer le jour et vérifier la remise à zéro des compteurs.
 */

export type XpCreditFields = {
  xp: number;
  daily: { key: string; answered: number; xp: number };
  weeklyXp: number;
  weeklyKey: string;
  lastActiveDay: string;
  streak: number;
};

/** Clé de JOUR CIVIL LOCALE (`YYYY-MM-DD`) — même contrat que `todayKey`. */
export function dayKey(ts: number = Date.now()): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}

/** Clé de SEMAINE LOCALE (`YYYY-Wn`) — même contrat que le store. */
export function weekKey(ts: number = Date.now()): string {
  const d = new Date(ts);
  const onejan = new Date(d.getFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - onejan.getTime()) / 86400000 + onejan.getDay() + 1) / 7);
  return `${d.getFullYear()}-W${week}`;
}

/** Série : inchangée le même jour, +1 la veille, sinon repart à 1. */
export function bumpStreak(lastActiveDay: string, today: string, streak: number): number {
  if (lastActiveDay === today) return streak;
  const y = new Date(`${today}T12:00:00`);
  y.setDate(y.getDate() - 1);
  const yKey = dayKey(y.getTime());
  if (lastActiveDay === yKey) return streak + 1;
  return 1;
}

/**
 * Crédit XP UNIQUE — la seule porte d'entrée de l'XP gagné.
 *
 * `questions` = nombre d'activités comptées comme des questions dans le quota
 * du jour ; 0 crédite l'XP sans consommer le quota (lecture d'une fiche).
 */
export function creditXp(
  state: XpCreditFields,
  xp: number,
  options: { questions?: number } = {},
  now: number = Date.now(),
): XpCreditFields {
  const today = dayKey(now);
  const wk = weekKey(now);
  const questions = Math.max(0, Math.floor(options.questions ?? 1));
  const daily =
    state.daily.key === today
      ? { ...state.daily, answered: state.daily.answered + questions, xp: state.daily.xp + xp }
      : { key: today, answered: questions, xp };
  const weeklyXp = state.weeklyKey === wk ? state.weeklyXp + xp : xp;
  return {
    xp: state.xp + xp,
    daily,
    weeklyXp,
    weeklyKey: wk,
    streak: bumpStreak(state.lastActiveDay, today, state.streak || 0),
    lastActiveDay: today,
  };
}
