/**
 * Cible quotidienne effective (UX-01B) — module pur, sans React ni store.
 *
 * Séparé de `daily-goal.ts` pour rester importable par les tests Node
 * (`node --experimental-strip-types`) sans charger le store Optimus.
 */

/**
 * Objectif quotidien par défaut, exprimé en questions — source de vérité
 * unique partagée par l'accueil (hero + plan de session) et par le tirage de
 * la session du jour. Ne pas redupliquer la valeur dans les routes.
 */
export const DEFAULT_DAILY_GOAL = 10;

/**
 * Objectif réellement applicable :
 *  - un entier fini strictement positif et inférieur ou égal à 100 est conservé ;
 *  - tout le reste (absent, 0, NaN, négatif, > 100) retombe sur
 *    `DEFAULT_DAILY_GOAL`.
 *
 * Le hook `useDailyGoal` renvoie `target = 0` quand aucun objectif n'a été
 * choisi : c'est ce cas que cette fonction normalise côté accueil.
 */
export function effectiveDailyGoal(target: number | null | undefined): number {
  if (typeof target !== "number" || !Number.isFinite(target)) return DEFAULT_DAILY_GOAL;
  if (!Number.isInteger(target) || target <= 0 || target > 100) return DEFAULT_DAILY_GOAL;
  return target;
}
