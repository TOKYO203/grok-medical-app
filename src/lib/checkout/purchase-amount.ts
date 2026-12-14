/**
 * Affichage d'un montant de commande — module PUR, aucune dépendance.
 *
 * POURQUOI CE MODULE (défaut du 2026-12-13)
 * `src/routes/achats.tsx` affichait `{purchase.amount.toLocaleString("fr-FR")} Ar`
 * en dur. La colonne `currency` existait pourtant déjà en base : une commande de
 * 18,99 € (stockée 1899, en centimes) s'affichait donc « 1 899 Ar ». Deux
 * mensonges d'un coup : la devise était fausse ET le montant multiplié par 100.
 *
 * Deux règles :
 *   1. la devise décide de l'interprétation du montant — EUR est stocké en unité
 *      MINEURE (centimes), MGA en Ariary entiers ;
 *   2. l'absence de devise vaut MGA (devise historique des commandes, cohérent
 *      avec `billingIntervalForAmount`), jamais « la devise du jour ».
 */

/** Devise par défaut d'une commande sans colonne `currency` renseignée. */
export const DEFAULT_PURCHASE_CURRENCY = "MGA";

/** Montant illisible : on affiche une absence, pas un chiffre inventé. */
export const MISSING_AMOUNT = "—";

const MGA_FORMAT = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

/** Devise normalisée : majuscules, sans espaces. Vide ⇒ MGA. */
export function normalizeCurrency(currency: string | null | undefined): string {
  const code = (currency ?? "").trim().toUpperCase();
  return code === "" ? DEFAULT_PURCHASE_CURRENCY : code;
}

/** `true` si le montant est exprimé en unité mineure (centimes). */
export function isMinorUnitCurrency(currency: string | null | undefined): boolean {
  // MGA (et son absence) est la seule devise dont les montants sont déjà
  // entiers dans notre base ; tout le reste vient de Lemon Squeezy en centimes.
  return normalizeCurrency(currency) !== DEFAULT_PURCHASE_CURRENCY;
}

/**
 * Formate un montant de commande pour l'affichage : `1899 EUR` ⇒ « 18,99 € »,
 * `15000 MGA` ⇒ « 15 000 Ar ». Ne lève jamais : une devise inconnue d'`Intl`
 * retombe sur « montant devise » plutôt que de casser la page.
 */
export function formatPurchaseAmount(
  amount: number | string | null | undefined,
  currency: string | null | undefined,
): string {
  // `Number(null)` vaut 0 : sans ce garde, une commande sans montant
  // s'afficherait « 0,00 € » — un chiffre inventé.
  if (amount === null || amount === undefined || amount === "") return MISSING_AMOUNT;
  const value = Number(amount);
  if (!Number.isFinite(value)) return MISSING_AMOUNT;

  const code = normalizeCurrency(currency);
  if (code === DEFAULT_PURCHASE_CURRENCY) {
    return `${MGA_FORMAT.format(value)} Ar`;
  }

  // Unités mineures : 1899 centimes ⇒ 18,99 €.
  const major = value / 100;
  try {
    return new Intl.NumberFormat("fr-FR", { style: "currency", currency: code }).format(major);
  } catch {
    // Code ISO inconnu du runtime : mieux vaut un montant brut qu'une exception.
    return `${MGA_FORMAT.format(major)} ${code}`;
  }
}
