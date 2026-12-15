/**
 * E45 — « Courbe de progression » : agrégation PURE de l'historique d'XP.
 *
 * Aucun React, aucun Zustand, aucun alias `@/` : directement testable sous
 * `node --experimental-strip-types`. La fonction est déterministe : le jour de
 * référence (`today`) est un paramètre explicite, jamais l'horloge réelle.
 *
 * Source unique : `xpHistory` (clé jour local `YYYY-MM-DD` → XP gagné ce jour),
 * alimenté par `creditXp` (src/state/xp-credit.ts). Les jours sans entrée ou
 * avec une valeur invalide valent 0 — aucune donnée n'est inventée.
 */
import { dayKey, pruneXpHistory, type XpHistory } from "../state/xp-credit.ts";

export type ProgressPoint = {
  /** Jour local `YYYY-MM-DD`. */
  date: string;
  /** XP gagné ce jour (0 si aucune activité). */
  xp: number;
  /** XP cumulé depuis le début de la fenêtre (croissant, jamais décroissant). */
  cumulative: number;
};

export type ProgressSeries = {
  /** Points triés par date croissante, incluant `today` comme dernier point. */
  points: ProgressPoint[];
  /** Taille effective de la fenêtre (jours). */
  days: number;
  /** Cumul d'XP sur la fenêtre. */
  totalXp: number;
  /** Nombre de jours avec un gain strictement positif. */
  activeDays: number;
  /** Meilleur gain quotidien de la fenêtre. */
  maxXp: number;
  /** Moyenne d'XP par jour sur la fenêtre (total / jours). */
  averageXp: number;
};

export type ProgressSeriesOptions = {
  /**
   * Jour de référence `YYYY-MM-DD`, OBLIGATOIRE : aucun repli sur l'horloge
   * réelle (déterminisme SSR/client et tests). Une valeur invalide produit une
   * série dégénérée ancrée sur cette valeur, jamais sur le jour courant.
   */
  today: string;
  /** Fenêtre en jours (7 ou 30 en pratique), bornée à 1..365. */
  days?: number;
};

const MAX_WINDOW_DAYS = 365;

function clampDays(days: number | undefined): number {
  const value = days === undefined || !Number.isFinite(days) ? 7 : Math.floor(days);
  return Math.min(MAX_WINDOW_DAYS, Math.max(1, value));
}

/** Clé du jour situé `offset` jours avant `today` (négatif = passé), en local. */
function shiftDay(today: string, offset: number): string {
  // Midi local : évite tout basculement de jour lors des changements d'heure.
  const date = new Date(`${today}T12:00:00`);
  if (Number.isNaN(date.getTime())) return today;
  date.setDate(date.getDate() + offset);
  return dayKey(date.getTime());
}

function xpForDay(history: XpHistory, date: string): number {
  const value = history[date];
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

/**
 * Construit la série des `days` derniers jours (du plus ancien à `today`).
 *
 * - jours manquants = 0 ; valeurs invalides = 0 ;
 * - cumul croissant (somme de la fenêtre uniquement) ;
 * - historique vide ⇒ points tous à 0, totaux à 0 (aucune invention).
 */
export function buildProgressSeries(
  history: XpHistory | null | undefined,
  options: ProgressSeriesOptions,
): ProgressSeries {
  const today = options.today;
  const days = clampDays(options.days);
  // Revalide et borne la source : seules les clés `YYYY-MM-DD` valides comptent.
  const safeHistory = pruneXpHistory(history);

  const points: ProgressPoint[] = [];
  let cumulative = 0;
  let activeDays = 0;
  let maxXp = 0;
  for (let index = days - 1; index >= 0; index -= 1) {
    const date = shiftDay(today, -index);
    const xp = xpForDay(safeHistory, date);
    cumulative += xp;
    if (xp > 0) activeDays += 1;
    if (xp > maxXp) maxXp = xp;
    points.push({ date, xp, cumulative });
  }

  return {
    points,
    days,
    totalXp: cumulative,
    activeDays,
    maxXp,
    averageXp: days > 0 ? cumulative / days : 0,
  };
}
