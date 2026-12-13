/**
 * « Fiche lue » — logique PURE de la boucle de progression (Lot 13, M1).
 *
 * Une fiche ne crédite son XP qu'UNE fois : le journal `fichesRead` (slug →
 * jour ISO `YYYY-MM-DD`) est la preuve de lecture, et une relecture ne rapporte
 * rien. Aucun crédit n'est déclenché par le défilement : seule l'action
 * explicite `markFicheRead` du store appelle ce module.
 *
 * Le module n'importe ni React ni Zustand ni alias `@/` : il est directement
 * testable sous `node --experimental-strip-types`.
 */
import { creditXp, dayKey, type XpCreditFields } from "./xp-credit.ts";

/** XP d'une fiche lue — raisonnable face à une question (10–16 XP). */
export const FICHE_READ_XP = 15;

/** Ce que la fonction a besoin de lire/écrire dans le store. */
export type FicheReadState = XpCreditFields & {
  /** Journal des fiches lues : slug → jour ISO (`YYYY-MM-DD`). */
  fichesRead: Record<string, string>;
};

export type FicheReadResult = {
  /** `true` seulement à la PREMIÈRE lecture (l'XP vient d'être crédité). */
  credited: boolean;
  /** XP réellement crédité — `0` en relecture. */
  xp: number;
  /** État complet après crédit (identique à l'entrée si rien n'est crédité). */
  next: FicheReadState;
};

/**
 * Crédite la lecture d'une fiche, une seule fois.
 *
 * `questions: 0` : lire une fiche alimente le total, le jour, la semaine et la
 * série, mais ne consomme PAS le quota quotidien de questions — ce n'est pas une
 * question répondue.
 */
export function creditFicheRead(
  state: FicheReadState,
  slug: string,
  now: number = Date.now(),
  amount: number = FICHE_READ_XP,
): FicheReadResult {
  const key = typeof slug === "string" ? slug.trim() : "";
  if (!key || Object.prototype.hasOwnProperty.call(state.fichesRead, key)) {
    return { credited: false, xp: 0, next: state };
  }
  const xp = Math.max(0, Math.floor(Number.isFinite(amount) ? amount : FICHE_READ_XP));
  const credit = creditXp(state, xp, { questions: 0 }, now);
  return {
    credited: true,
    xp,
    next: {
      ...credit,
      fichesRead: { ...state.fichesRead, [key]: dayKey(now) },
    },
  };
}
