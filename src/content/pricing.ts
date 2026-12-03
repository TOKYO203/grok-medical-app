/**
 * Source unique des prix Optimus — Mission International, Session 1 (A01).
 *
 * Les montants de référence restent en Ariary (MGA) : c'est la devise de
 * paiement Mobile Money et celle des montants officiels des commandes
 * (`orderAmount` dans src/content/purchase-order.ts). L'affichage en EUR est
 * un équivalent indicatif pensé pour les visiteurs internationaux — aucune
 * requête réseau, aucun service de taux tiers.
 *
 * Le dollar est RETIRÉ (décision tarifaire Lot 1) : deux devises seulement,
 * MGA pour Madagascar et EUR pour l'international facturé par carte.
 */

export const CURRENCIES = ["MGA", "EUR"] as const;
export type Currency = (typeof CURRENCIES)[number];

/**
 * Devises RETIRÉES du produit (décision tarifaire Lot 1 : Europe uniquement).
 * Conservées ici uniquement pour que les garde-fous historiques qui vérifient
 * la liste des devises documentent la sortie au lieu de la subir.
 */
export const RETIRED_CURRENCIES = ["USD"] as const;

/**
 * Prix de référence.
 *
 * `subscriptionMonth` (15 000 Ar) et `subscriptionQuarter` (35 000 Ar) sont
 * les DEUX offres d'abonnement réellement facturées par le tunnel de commande :
 * le mensuel est l'ancre d'entrée, le trimestriel l'offre mise en avant.
 *
 * `deck` et `specialty` restent les montants servis par le tunnel de commande
 * historique (`orderAmount` dans src/content/purchase-order.ts) : ils ne sont
 * plus mis en avant commercialement, mais le tunnel existe toujours et ses
 * montants ne doivent PAS diverger de ce qu'il facture réellement.
 */
export const PRICES_MGA = {
  subscriptionMonth: 15_000,
  subscriptionQuarter: 35_000,
  deck: 15_000,
  specialty: 22_000,
} as const;

/** Durée de l'abonnement, en mois (sert aux libellés « / 3 mois »). */
export const SUBSCRIPTION_MONTHS = 3;

/**
 * Taux indicatifs : 1 unité de devise = X Ariary.
 * Volontairement constants et documentés : l'application doit rester
 * utilisable hors ligne et ne dépendre d'aucune API externe.
 * À réviser à chaque recalibrage tarifaire.
 */
export const INDICATIVE_RATES: Record<Exclude<Currency, "MGA">, number> = {
  EUR: 5_000,
};

export function convertFromMga(amountMga: number, currency: Currency): number {
  if (currency === "MGA") return amountMga;
  return amountMga / INDICATIVE_RATES[currency];
}

export function formatPrice(amountMga: number, currency: Currency): string {
  if (currency === "MGA") {
    return amountMga.toLocaleString("fr-FR") + " Ar";
  }
  const converted = convertFromMga(amountMga, currency);
  const formatted = converted.toLocaleString("fr-FR", {
    minimumFractionDigits: converted < 10 ? 1 : 0,
    maximumFractionDigits: converted < 10 ? 1 : 0,
  });
  return "≈ " + formatted + " €";
}

/**
 * Devise présomptive du visiteur : Madagascar → MGA, sinon EUR.
 *
 * Détection purement locale (fuseau horaire + langue), sans géolocalisation
 * ni réseau. Le dollar n'existe plus : tout visiteur hors Madagascar voit les
 * équivalents indicatifs en euros, et le paiement international est facturé
 * en euros par Lemon Squeezy.
 */
export function detectPreferredCurrency(): Currency {
  if (typeof navigator === "undefined") return "MGA";
  try {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
    if (timeZone === "Africa/Antananarivo" || /(^|-)mg$/i.test(navigator.language)) {
      return "MGA";
    }
  } catch {
    // Environnement sans Intl complet : on reste sur la devise locale.
    return "MGA";
  }
  return "EUR";
}
