import { specialtyCodeFromLabel } from "../lib/library/specialty-label.ts";
import {
  DEFAULT_BILLING_INTERVAL,
  type BillingInterval,
} from "./international.ts";
import { PRICES_MGA, SUBSCRIPTION_MONTHS } from "./pricing.ts";

export const PREMIUM_SPECIALTIES = [
  { id: "neurologie", label: "Neurologie", code: "NEURO" },
  { id: "cardiologie", label: "Cardiologie", code: "CARDIO" },
  { id: "infectiologie", label: "Infectiologie", code: "INFECTIO" },
  { id: "urgences", label: "Urgences", code: "URGENCES" },
  { id: "dermatologie", label: "Dermatologie", code: "DERMATO" },
] as const;

/**
 * Offres commerciales servies par le tunnel de commande.
 *
 * `subscription` (Abonnement Trimestriel, 15 000 Ar / 3 mois) est une offre
 * GLOBALE : elle n'appartient à aucune spécialité et n'a pas de numéro de
 * module. C'est pour ça que `PremiumOrder.specialty` accepte la sentinelle
 * `ALL_SPECIALTIES` et que `normalizePremiumOrderInput()` force ces deux champs
 * côté serveur — le client ne décide jamais de la forme d'une commande.
 */
export type PremiumOffer = "deck" | "specialty" | "subscription";
export type PremiumSpecialtyId = (typeof PREMIUM_SPECIALTIES)[number]["id"];

/** Spécialité factice portée par un abonnement : tout le catalogue Premium. */
export const ALL_SPECIALTIES = "all";

/** Spécialité telle qu'elle est stockée sur une commande. */
export type OrderSpecialty = PremiumSpecialtyId | typeof ALL_SPECIALTIES;

/**
 * Produit de licence de l'abonnement.
 *
 * `OPTIMUS_PRO` est le droit qui ouvre l'INTÉGRALITÉ du contenu Premium dans
 * tous les contrôles d'accès existants (`hasAccess`, `caseAccessible`,
 * `hasClinicalAccess`, `demarche.$id`). En réutiliser le code plutôt que d'en
 * inventer un nouveau (`OPTIMUS_SUB_QUARTER`) évite d'avoir à modifier six
 * gardes d'accès et de risquer d'en oublier une : l'échéance, elle, est portée
 * par la licence (`expires_at` / `expiresAt`), pas par le code produit.
 *
 * Ré-exporté par `src/lib/cloud/subscription.ts` (source unique).
 */
export const SUBSCRIPTION_PRODUCT = "OPTIMUS_PRO";

/** Toutes les offres, dans l'ordre d'affichage commercial. */
export const PREMIUM_OFFERS = ["subscription", "specialty", "deck"] as const;

export function isPremiumOffer(value: unknown): value is PremiumOffer {
  return value === "deck" || value === "specialty" || value === "subscription";
}

export function isSubscriptionOffer(offer: PremiumOffer): boolean {
  return offer === "subscription";
}

export const PURCHASE_PROGRESS_STATUSES = [
  "created",
  "instructions_requested",
  "proof_ready",
  "verification_pending",
  "payment_verified",
  "delivered",
] as const;

export const PURCHASE_STATUSES = [
  ...PURCHASE_PROGRESS_STATUSES,
  "rejected",
  "refunded",
] as const;

export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number];
export type PurchaseProgressStatus = (typeof PURCHASE_PROGRESS_STATUSES)[number];

export type PremiumOrder = {
  reference: string;
  offer: PremiumOffer;
  specialty: OrderSpecialty;
  deckNumber: number;
  /**
   * Cadence de l'abonnement (`month` = 15 000 Ar / 6,99 €,
   * `quarter` = 35 000 Ar / 18,99 €). Absent ⇒ trimestre.
   *
   * Ce champ n'est PAS persisté : aucune migration n'est introduite. Les
   * chemins de livraison qui relisent une ligne en base redéduisent la cadence
   * depuis le montant et la devise (`billingIntervalForAmount`).
   */
  interval?: BillingInterval;
};

export type PremiumPurchase = PremiumOrder & {
  product: string;
  label: string;
  amount: number;
  /**
   * Devise ISO 4217 de `amount` (unité MINEURE pour EUR : 1899 = 18,99 €).
   *
   * La colonne existe en base depuis la migration 0016 et la lecture la ramenait
   * déjà (`PurchaseRow.currency`), mais elle n'était pas exposée ici : l'écran
   * « Mes achats » affichait donc « 1 899 Ar » pour une commande de 18,99 €.
   * Optionnelle : les copies locales antérieures n'ont pas la clé — l'absence
   * vaut MGA (devise historique), exactement comme `billingIntervalForAmount`.
   */
  currency?: string | null;
  status: PurchaseStatus;
  proofAttached: boolean;
  createdAt: number;
  updatedAt: number;
};

export type PurchaseDeviceRequest = {
  optimusId: string;
  deviceId: string;
  deviceKeyId: string;
  publicKey: string;
};

const PREMIUM_SPECIALTY_BY_CODE: Record<string, PremiumSpecialtyId> = Object.fromEntries(
  PREMIUM_SPECIALTIES.map((specialty) => [specialty.code, specialty.id]),
);

/**
 * Spécialité Premium correspondant à un libellé de contenu (cas, démarche…).
 *
 * Source unique de vérité partagée par les CTA « Débloquer la spécialité » :
 * le produit proposé doit suivre le MÊME ordre de priorité que
 * `specialtyCodeFromLabel` (donc que l'accès réel `specialtyPackProduct`).
 * Renvoie `null` si le contenu n'appartient à aucune famille premium.
 */
export function premiumSpecialtyIdFor(specialtyLabel: string): PremiumSpecialtyId | null {
  return PREMIUM_SPECIALTY_BY_CODE[specialtyCodeFromLabel(specialtyLabel)] ?? null;
}

/**
 * Montant facturé, en Ariary — TOUJOURS lu dans `pricing.ts`.
 *
 * Historiquement `3_000` / `27_000` étaient écrits ici : deux sources de prix
 * pour un même produit (ABO-2). L'abonnement ajoute une troisième valeur, donc
 * le montant vient désormais de la source unique affichée sur `/tarifs`.
 *
 * L'abonnement a DEUX cadences : 15 000 Ar le mois (ancre) et 35 000 Ar le
 * trimestre (offre mise en avant, valeur par défaut).
 */
export function orderAmount(order: PremiumOrder): number {
  if (order.offer === "subscription") {
    return order.interval === "month"
      ? PRICES_MGA.subscriptionMonth
      : PRICES_MGA.subscriptionQuarter;
  }
  return order.offer === "specialty" ? PRICES_MGA.specialty : PRICES_MGA.deck;
}

export function orderProduct(order: PremiumOrder): string {
  if (order.offer === "subscription") return SUBSCRIPTION_PRODUCT;
  const specialty = PREMIUM_SPECIALTIES.find((item) => item.id === order.specialty);
  if (!specialty) throw new Error("Spécialité Premium inconnue");
  return order.offer === "specialty"
    ? `${specialty.code}_PACK_15`
    : `${specialty.code}_DECK_${String(order.deckNumber).padStart(2, "0")}`;
}

export function orderLabel(order: PremiumOrder): string {
  if (order.offer === "subscription") {
    return order.interval === "month"
      ? "Abonnement Mensuel · Accès illimité 1 mois"
      : `Abonnement Trimestriel · Accès illimité ${SUBSCRIPTION_MONTHS} mois`;
  }
  const specialty = PREMIUM_SPECIALTIES.find((item) => item.id === order.specialty);
  if (!specialty) throw new Error("Spécialité Premium inconnue");
  return order.offer === "specialty"
    ? `${specialty.label} · spécialité complète (15 modules)`
    : `${specialty.label} · Module ${order.deckNumber}/10`;
}

/**
 * Durée de la licence émise à la livraison, en jours — `null` = perpétuelle.
 *
 * Un module ou une spécialité s'achètent une fois : la licence n'expire pas
 * avant `SUBSCRIPTION_MONTHS` mois (règle métier « aucun accès à vie », 90 j).
 * L'abonnement, lui, suit sa CADENCE : 30 jours pour le mensuel, 90 jours pour
 * le trimestriel (`interval` par défaut = trimestre, comportement historique).
 */
export function licenseDurationDays(
  offer: PremiumOffer,
  interval: BillingInterval = DEFAULT_BILLING_INTERVAL,
): number {
  if (offer === "subscription") return interval === "month" ? 30 : 90;
  // Règle métier : aucun accès à vie. Tous les tiers à l'unité durent 90 jours.
  return 90;
}

/**
 * Date d'expiration de la licence à émettre, en ISO 8601 (`null` = à vie).
 *
 * Fonction PURE : le serveur la calcule au moment de la livraison et l'écrit
 * dans `activation_keys.expires_at`, puis la signe dans le reçu. La même règle
 * sert donc à la base, au reçu et à l'affichage — impossible qu'elles divergent.
 */
export function licenseExpiryFor(
  offer: PremiumOffer,
  now = Date.now(),
  interval: BillingInterval = DEFAULT_BILLING_INTERVAL,
): string {
  // Retourne TOUJOURS une date — plus aucune licence à vie possible.
  return new Date(now + licenseDurationDays(offer, interval) * 86_400_000).toISOString();
}

/**
 * Cadence déduite du MONTANT et de la DEVISE d'une commande existante.
 *
 * Aucune colonne `interval` n'est persistée (pas de migration au Lot 1) : un
 * chemin de livraison qui relit une ligne `purchase_orders` retrouve donc la
 * cadence par les montants facturés, qui sont uniques.
 *   · EUR (centimes) : 699 → mois, 1899 → trimestre ;
 *   · MGA            : 15 000 → mois, 35 000 → trimestre ;
 *   · tout le reste  : trimestre (offre par défaut, comportement historique).
 */
export function billingIntervalForAmount(
  amount: number | string | null | undefined,
  currency: string | null | undefined,
): BillingInterval {
  const value = Number(amount);
  if (!Number.isFinite(value)) return DEFAULT_BILLING_INTERVAL;
  const code = (currency ?? "").trim().toUpperCase();
  if (code === "EUR") {
    if (value === 699) return "month";
    if (value === 1899) return "quarter";
    return DEFAULT_BILLING_INTERVAL;
  }
  if (code === "MGA" || code === "") {
    // `MGA` est la devise historique des commandes ; sans devise connue, les
    // montants en Ariary restent la seule lecture plausible.
    if (value === PRICES_MGA.subscriptionMonth) return "month";
    if (value === PRICES_MGA.subscriptionQuarter) return "quarter";
  }
  return DEFAULT_BILLING_INTERVAL;
}

/**
 * Normalise la forme d'une commande CÔTÉ SERVEUR.
 *
 * Le client envoie ce qu'il sait (une offre, éventuellement une spécialité, un
 * numéro de module et une cadence) ; c'est cette fonction qui décide de la forme
 * canonique :
 *   · abonnement → spécialité `all`, module 1, cadence validée (défaut
 *     trimestre) : aucun choix de spécialité n'a de sens, et stocker celle qui
 *     traînait dans le formulaire serait un mensonge ;
 *   · offre à l'unité → spécialité ET module obligatoires, cadence FORCÉE au
 *     trimestre (une offre à l'unité n'a pas de cadence).
 *
 * Elle vit dans le domaine (module pur) pour être testable sans base ni réseau.
 */
export function normalizePremiumOrderInput(input: {
  offer: PremiumOffer;
  specialty?: string | null;
  deckNumber?: number | null;
  interval?: string | null;
}): {
  offer: PremiumOffer;
  specialty: OrderSpecialty;
  deckNumber: number;
  interval: BillingInterval;
} {
  const interval = readBillingInterval(input.interval);
  if (input.offer === "subscription") {
    return { offer: input.offer, specialty: ALL_SPECIALTIES, deckNumber: 1, interval };
  }
  const specialty = PREMIUM_SPECIALTIES.find((item) => item.id === input.specialty);
  if (!specialty) throw new Error("Spécialité Premium inconnue");
  if (input.offer === "specialty") {
    return {
      offer: input.offer,
      specialty: specialty.id,
      deckNumber: 1,
      interval: DEFAULT_BILLING_INTERVAL,
    };
  }
  const deckNumber = Number(input.deckNumber);
  if (!Number.isInteger(deckNumber) || deckNumber < 1 || deckNumber > 10) {
    throw new Error("Module Premium invalide");
  }
  return {
    offer: input.offer,
    specialty: specialty.id,
    deckNumber,
    interval: DEFAULT_BILLING_INTERVAL,
  };
}

/**
 * Valide une cadence reçue du client. Absente ou vide ⇒ trimestre (défaut) ;
 * toute autre valeur ⇒ refus explicite plutôt qu'une commande ambiguë.
 */
export function readBillingInterval(value: unknown): BillingInterval {
  if (value === undefined || value === null || value === "") {
    return DEFAULT_BILLING_INTERVAL;
  }
  if (value === "month" || value === "quarter") return value;
  throw new Error("Cadence d'abonnement invalide");
}

/**
 * Référence de commande : `CMD-<horodatage base36>-<8 hex>` pour les achats à
 * l'unité, `CMD-SUB-<horodatage base36>-<8 hex>` pour l'abonnement.
 *
 * Le segment `SUB` rend l'offre lisible dans une conversation Mobile Money ou
 * dans le back-office, SANS servir de contrôle (le serveur relit toujours
 * `offer` en base). L'unicité vient du suffixe aléatoire de 32 bits + de la clé
 * primaire `purchase_orders.reference` : deux commandes ne peuvent pas la
 * partager, y compris deux demandes simultanées.
 */
export const PURCHASE_REFERENCE_PATTERN = /^CMD-(?:SUB-)?[A-Z0-9]+-[A-F0-9]{8}$/;

export function purchaseReferencePrefix(offer: PremiumOffer): string {
  return offer === "subscription" ? "CMD-SUB" : "CMD";
}

export function purchaseStatusRank(status: PurchaseStatus): number {
  const progressRank = PURCHASE_PROGRESS_STATUSES.indexOf(status as PurchaseProgressStatus);
  return progressRank >= 0 ? progressRank : PURCHASE_PROGRESS_STATUSES.indexOf("verification_pending");
}

export function isTerminalPurchaseStatus(status: PurchaseStatus): boolean {
  return status === "delivered" || status === "rejected" || status === "refunded";
}

export function advancePurchase(
  order: PremiumOrder,
  status: PurchaseStatus,
  previous?: PremiumPurchase,
  proofAttached = false,
  now = Date.now(),
): PremiumPurchase {
  const product = orderProduct(order);
  const sameProduct = previous?.reference === order.reference && previous.product === product;
  const previousIsTerminal = sameProduct && previous ? isTerminalPurchaseStatus(previous.status) : false;
  const requestedProgressStatus = PURCHASE_PROGRESS_STATUSES.includes(status as PurchaseProgressStatus);
  const previousProgressStatus = previous
    ? PURCHASE_PROGRESS_STATUSES.includes(previous.status as PurchaseProgressStatus)
    : false;
  const nextStatus =
    previousIsTerminal && previous
      ? previous.status
      : sameProduct &&
          previous &&
          requestedProgressStatus &&
          previousProgressStatus &&
          purchaseStatusRank(previous.status) > purchaseStatusRank(status)
        ? previous.status
        : status;

  return {
    ...order,
    product,
    label: orderLabel(order),
    amount: orderAmount(order),
    status: nextStatus,
    proofAttached: Boolean((sameProduct && previous?.proofAttached) || proofAttached),
    createdAt: sameProduct && previous ? previous.createdAt : now,
    updatedAt: now,
  };
}

export function paymentRequestMessage(order: PremiumOrder, optimusId: string): string {
  return [
    "DEMANDE DE PAIEMENT OPTIMUS",
    `Référence : ${order.reference}`,
    `Offre : ${orderLabel(order)}`,
    `Montant : ${orderAmount(order).toLocaleString("fr-FR")} Ar`,
    `Produit : ${orderProduct(order)}`,
    `Optimus ID : ${optimusId}`,
    "Merci de confirmer la disponibilité et de communiquer le numéro Mobile Money officiel du canal de paiement.",
  ].join("\n");
}

export function fulfillmentRequestMessage(
  order: PremiumOrder,
  device: PurchaseDeviceRequest,
  paymentReference?: string,
): string {
  return [
    "COMMANDE OPTIMUS PAYÉE",
    `Référence : ${order.reference}`,
    `Offre : ${orderLabel(order)}`,
    `Montant : ${orderAmount(order).toLocaleString("fr-FR")} Ar`,
    `Produit : ${orderProduct(order)}`,
    `Optimus ID : ${device.optimusId}`,
    ...(paymentReference ? [`Transaction Mobile Money : ${paymentReference}`] : []),
    "",
    "DEMANDE APPAREIL SÉCURISÉE",
    JSON.stringify({
      format: "optimus-device-request-v1",
      order_ref: order.reference,
      product: orderProduct(order),
      optimus_id: device.optimusId,
      device_id: device.deviceId,
      device_key_id: device.deviceKeyId,
      public_key: device.publicKey,
    }),
  ].join("\n");
}
