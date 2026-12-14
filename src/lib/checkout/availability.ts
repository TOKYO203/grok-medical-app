/**
 * Décision PURE : l'abonnement de /tarifs est-il réellement payable ?
 *
 * POURQUOI CE MODULE
 * `/tarifs` affichait `data-tarifs-subscription-state="available"` en dur et un
 * badge « Paiement ouvert », alors que la configuration Mobile Money peut
 * manquer côté serveur : le tunnel s'arrêtait ensuite sur « instructions non
 * configurées ». La page promettait donc un canal qui n'existait pas.
 *
 * La règle de la page (« n'annoncer payable que ce qui est payable ») exige que
 * l'état AFFICHÉ soit le résultat d'une décision, jamais d'une constante. Cette
 * décision vit ici, sans I/O ni serveur, pour être testée sous `node --test`.
 *
 * Les configurations sont passées par l'appelant :
 *   • `mobileMoneyConfigured` vient du serveur (`paymentConfiguration()` /
 *     `isAriariConfigured()`), jamais d'une valeur écrite dans le JSX ;
 *   • `cardConfigured` vient de la configuration Lemon Squeezy déjà lue par la
 *     page (`isLemonCheckoutConfigured`).
 */

export type SubscriptionAvailability = "available" | "card-only" | "unavailable";

export type SubscriptionAvailabilityInput = {
  mobileMoneyConfigured: boolean;
  cardConfigured: boolean;
};

/**
 * État de l'abonnement.
 *
 *   • `available`  → au moins Mobile Money est configuré (le badge peut dire
 *                    « Paiement ouvert ») ;
 *   • `card-only`  → seule la carte est configurée : le badge doit nommer la
 *                    carte, jamais Mobile Money ;
 *   • `unavailable` → aucun canal confirmé (ou configuration indéterminée).
 */
export function resolveSubscriptionAvailability(
  input: SubscriptionAvailabilityInput,
): SubscriptionAvailability {
  if (input.mobileMoneyConfigured === true) return "available";
  if (input.cardConfigured === true) return "card-only";
  return "unavailable";
}

export type SubscriptionAvailabilityBadge = {
  label: string;
  tone: "success" | "accent" | "neutral";
};

/**
 * Libellé et ton du badge — dérivés de l'état, pas écrits dans la page.
 *
 * `unavailable` couvre aussi le repli quand le loader n'a pas pu lire la
 * configuration : on n'affiche jamais « Paiement ouvert » sans confirmation.
 */
export function subscriptionAvailabilityBadge(
  state: SubscriptionAvailability,
): SubscriptionAvailabilityBadge {
  switch (state) {
    case "available":
      return { label: "Paiement ouvert", tone: "success" };
    case "card-only":
      return { label: "Paiement par carte", tone: "accent" };
    case "unavailable":
      return { label: "Paiement indisponible", tone: "neutral" };
  }
}
