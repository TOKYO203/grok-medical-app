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

/** E45 — historique quotidien d'XP : clé jour local (`YYYY-MM-DD`) → XP gagné. */
export type XpHistory = Record<string, number>;

/** E45 — borne de l'historique : au plus 180 jours conservés (purge déterministe). */
export const XP_HISTORY_MAX_DAYS = 180;

const XP_HISTORY_DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export type XpCreditFields = {
  xp: number;
  daily: { key: string; answered: number; xp: number };
  weeklyXp: number;
  weeklyKey: string;
  lastActiveDay: string;
  streak: number;
  /** E45 — historique quotidien d'XP. Optionnel en entrée pour rétrocompatibilité. */
  xpHistory?: XpHistory;
};

/** Clé de JOUR CIVIL LOCALE (`YYYY-MM-DD`) — même contrat que `todayKey`. */
export function dayKey(ts: number = Date.now()): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}

/**
 * Seuil de jour (clé `YYYY-MM-DD`) : `maxDays` jours avant `today` inclus.
 * `null` si `today` est absent ou invalide (aucune borne calendaire).
 * Calcul en jour civil local (midi) pour rester cohérent avec `dayKey`.
 */
function dayCutoff(today: string | undefined, maxDays: number): string | null {
  if (typeof today !== "string" || !XP_HISTORY_DAY_RE.test(today)) return null;
  const date = new Date(`${today}T12:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  date.setDate(date.getDate() - (maxDays - 1));
  return dayKey(date.getTime());
}

/**
 * E45 — purge déterministe de l'historique d'XP.
 *
 * Ne garde que les clés `YYYY-MM-DD` valides portant un nombre fini ≥ 0, trie
 * les jours par ordre croissant et conserve les `maxDays` plus récents. Quand
 * `today` est fourni (clé `YYYY-MM-DD`), toute clé STRICTEMENT antérieure à
 * `today − (maxDays − 1)` jours est rejetée : la borne est calendaire, pas
 * seulement un plafond d'entrées (un historique clairsemé ne garde jamais de
 * jour de plus de `maxDays` jours). Le résultat est un objet neuf (jamais de
 * mutation de l'entrée).
 */
export function pruneXpHistory(
  history: XpHistory | null | undefined,
  maxDays: number = XP_HISTORY_MAX_DAYS,
  today?: string,
): XpHistory {
  const source = history && typeof history === "object" ? history : {};
  const limit = Number.isFinite(maxDays) ? Math.max(0, Math.floor(maxDays)) : XP_HISTORY_MAX_DAYS;
  if (limit === 0) return {};
  const cutoff = dayCutoff(today, limit);
  const entries = Object.entries(source)
    .filter(
      ([key, value]) =>
        XP_HISTORY_DAY_RE.test(key) &&
        typeof value === "number" &&
        Number.isFinite(value) &&
        value >= 0 &&
        (cutoff === null || key >= cutoff),
    )
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const kept = entries.slice(-limit);
  return Object.fromEntries(kept.map(([key, value]) => [key, Math.floor(value)]));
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
): XpCreditFields & { xpHistory: XpHistory } {
  const today = dayKey(now);
  const wk = weekKey(now);
  const questions = Math.max(0, Math.floor(options.questions ?? 1));
  const daily =
    state.daily.key === today
      ? { ...state.daily, answered: state.daily.answered + questions, xp: state.daily.xp + xp }
      : { key: today, answered: questions, xp };
  const weeklyXp = state.weeklyKey === wk ? state.weeklyXp + xp : xp;
  // E45 — historique quotidien : le GAIN du jour s'ajoute (pas `daily.xp`, qui
  // peut être remis à zéro par sa clé). Un gain nul ou invalide ne crée pas
  // d'entrée. La purge garde les 180 jours les plus récents (borne calendaire
  // sur `today` ET plafond d'entrées), déterministe.
  const gain = Number.isFinite(xp) ? Math.max(0, Math.floor(xp)) : 0;
  const previousHistory = pruneXpHistory(state.xpHistory, XP_HISTORY_MAX_DAYS, today);
  const xpHistory =
    gain > 0
      ? pruneXpHistory(
          {
            ...previousHistory,
            [today]: (previousHistory[today] ?? 0) + gain,
          },
          XP_HISTORY_MAX_DAYS,
          today,
        )
      : previousHistory;
  return {
    xp: state.xp + xp,
    daily,
    weeklyXp,
    weeklyKey: wk,
    streak: bumpStreak(state.lastActiveDay, today, state.streak || 0),
    lastActiveDay: today,
    xpHistory,
  };
}
