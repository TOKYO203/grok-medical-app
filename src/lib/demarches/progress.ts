/**
 * Reprise d'une démarche diagnostique — logique pure, sans React.
 *
 * Choix de stockage : `sessionStorage`, une clé par démarche
 * (`optimus.demarche.<id>`). Pourquoi pas le store persisté ?
 *  - la reprise ne concerne qu'un onglet : elle doit survivre à un refresh,
 *    pas à la fermeture du navigateur ni à une synchronisation cloud ;
 *  - aucune nouvelle clé de store ⇒ aucune migration de schéma, aucun risque
 *    de collision avec les sauvegardes existantes (`caseSessions`, …) ;
 *  - `sessionStorage` est propre à l'onglet : deux onglets ouverts sur deux
 *    démarches ne se marchent pas dessus.
 * La progression est écrite à chaque changement d'étape et la clé est
 * supprimée dès que la démarche est terminée (plus rien à reprendre).
 */

/** Préfixe des clés de reprise — une clé par démarche. */
export const DEMARCHE_PROGRESS_PREFIX = "optimus.demarche.";

export type DemarcheProgress = {
  /** Index (0-based) de l'étape à reprendre. */
  step: number;
  /** Nombre de décisions justes déjà obtenues. */
  correct: number;
};

/** Clé `sessionStorage` d'une démarche (une par identifiant). */
export function demarcheProgressKey(id: string): string {
  return `${DEMARCHE_PROGRESS_PREFIX}${id}`;
}

/** Entier fini ≥ 0, sinon `null`. */
function toCount(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.max(0, Math.floor(value));
}

/**
 * Relit une progression sauvegardée.
 * Renvoie `null` — donc « rien à reprendre, repartir de l'étape 1 » — quand :
 *  - il n'y a pas de valeur, elle est illisible ou d'une autre forme ;
 *  - l'étape vaut 0 (aucune décision franchie) ;
 *  - l'étape a atteint la fin de la démarche (session terminée) ;
 *  - le total est inconnu (0 étape).
 * Le score est borné à `[0, total]` pour ne jamais afficher un score
 * supérieur au nombre de décisions.
 */
export function parseDemarcheProgress(raw: string | null, total: number): DemarcheProgress | null {
  if (!raw || !Number.isFinite(total) || total <= 0) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const record = parsed as { step?: unknown; correct?: unknown };
  const step = toCount(record.step);
  if (step === null || step <= 0 || step >= total) return null;
  const correct = toCount(record.correct) ?? 0;
  // Une étape ne se répond qu'une fois : le score ne peut pas dépasser
  // l'étape atteinte (ni le total, par construction).
  return { step, correct: Math.min(correct, step) };
}

/** Sérialise l'état courant d'une démarche en cours. */
export function serializeDemarcheProgress(progress: DemarcheProgress): string {
  return JSON.stringify({
    step: Math.max(0, Math.floor(progress.step)),
    correct: Math.max(0, Math.floor(progress.correct)),
  });
}

/**
 * Lecture défensive : stockage absent (rendu serveur) ou refusé (navigation
 * privée, quota) ⇒ `null`, la démarche repart simplement de l'étape 1.
 */
export function readDemarcheProgressRaw(id: string): string | null {
  try {
    if (typeof window === "undefined") return null;
    return window.sessionStorage.getItem(demarcheProgressKey(id));
  } catch {
    return null;
  }
}

/** Écrit la progression de l'étape en cours — sans jamais faire échouer l'UI. */
export function writeDemarcheProgress(id: string, progress: DemarcheProgress): void {
  try {
    if (typeof window === "undefined") return;
    window.sessionStorage.setItem(demarcheProgressKey(id), serializeDemarcheProgress(progress));
  } catch {
    // Stockage indisponible : la reprise est un confort, pas un prérequis.
  }
}

/** Supprime la progression : la démarche est terminée, plus rien à reprendre. */
export function clearDemarcheProgress(id: string): void {
  try {
    if (typeof window === "undefined") return;
    window.sessionStorage.removeItem(demarcheProgressKey(id));
  } catch {
    // Idem : l'absence de stockage ne doit pas bloquer la fin de démarche.
  }
}
