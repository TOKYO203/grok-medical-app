/**
 * Fenêtres de progression À L'AFFICHAGE (L4-2) — module VOLONTAIREMENT PUR
 * (aucun import) : testable sous `node --experimental-strip-types`, réutilisable
 * côté route comme côté composant.
 *
 * Pourquoi ces sélecteurs : les compteurs persistés ne sont remis à jour qu'à la
 * PROCHAINE activité. `weeklyXp` ne bascule qu'à la première réponse de la
 * semaine, et `streak` n'est corrigé qu'au prochain `recordAnswer` (voir la
 * logique `bumpStreak` de src/state/store.ts). Entre-temps, un profil rouvert
 * sans activité afficherait la semaine dernière et une série déjà rompue.
 *
 * Ces fonctions normalisent donc la LECTURE. Elles ne modifient jamais la
 * persistance : la valeur enregistrée reste la valeur enregistrée.
 */

/**
 * Même formule que `weekKey` (src/state/store.ts) et `currentWeekKey`
 * (src/lib/weekly-challenge-model.ts) — une seule convention par contrat,
 * dupliquée ici uniquement pour garder le module sans import.
 */
export function weekKeyFor(ts: number | Date = Date.now()): string {
  const d = new Date(toTime(ts));
  const onejan = new Date(d.getFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - onejan.getTime()) / 86400000 + onejan.getDay() + 1) / 7);
  return `${d.getFullYear()}-W${week}`;
}

/**
 * XP hebdomadaire réellement affichable : 0 si la clé persistée n'est pas la
 * semaine courante (la valeur d'une semaine passée ne doit jamais s'afficher
 * comme « cette semaine »).
 */
export function weeklyXpForDisplay(
  weeklyKey: string,
  weeklyXp: number,
  now: number | Date = Date.now(),
): number {
  if (weeklyKey !== weekKeyFor(now)) return 0;
  return Number.isFinite(weeklyXp) ? Math.max(0, weeklyXp) : 0;
}

/**
 * Série réelle au moment de l'affichage : inchangée si la dernière activité est
 * aujourd'hui ou hier (la série court encore), 0 au-delà — sans attendre la
 * prochaine réponse pour « casser » le compteur visuel.
 */
export function effectiveStreak(
  lastActiveDay: string,
  streak: number,
  now: number | Date = Date.now(),
): number {
  const current =
    typeof streak === "number" && Number.isFinite(streak) ? Math.max(0, Math.floor(streak)) : 0;
  if (current === 0) return 0;
  const ts = toTime(now);
  if (lastActiveDay === dayKey(ts) || lastActiveDay === yesterdayKey(ts)) return current;
  return 0;
}

/** Clé `YYYY-MM-DD` locale — même format que `todayKey` (src/lib/utils.ts). */
function dayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function yesterdayKey(ts: number): string {
  const d = new Date(ts);
  d.setDate(d.getDate() - 1);
  return dayKey(d.getTime());
}

function toTime(now: number | Date): number {
  return now instanceof Date ? now.getTime() : now;
}
