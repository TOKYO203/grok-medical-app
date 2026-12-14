/**
 * Page de retour de paiement (`/paiement-retour`) — décision PURE, sans JSX.
 *
 * POURQUOI CE MODULE (défaut du 2026-12-13)
 * La page ne parlait que de Mobile Money, même pour un achat par carte : un
 * client qui venait de payer 18,99 € par carte lisait « Ton paiement Mobile
 * Money a été reçu ». Le canal décide pourtant de ce qu'on peut promettre :
 *   · carte      → « Paiement reçu par carte, licence en cours d'activation » ;
 *   · Mobile Money → texte historique (référence Ariari) ;
 *   · échec      → message honnête, AUCUNE promesse de licence.
 *
 * La logique de décision vit ici (testable sans navigateur) ; le composant ne
 * fait que rendre ce qu'elle renvoie. Aucune donnée de paiement n'est affichée
 * si elle est absente : la référence manquante vaut « — ».
 */

/** Canal de paiement réellement utilisé. */
export type PaymentChannel = "card" | "mobile-money";

/** Issue lisible à partir du `status` renvoyé par le prestataire. */
export type PaymentOutcome = "success" | "failure" | "pending";

/**
 * Paramètres d'URL acceptés par la page de retour.
 * `null` est toléré : un paramètre présent mais vide arrive sous cette forme
 * selon la façon dont l'URL a été construite ; il vaut alors « absent ».
 */
export type PaymentReturnSearch = {
  status?: string | null;
  payment_id?: string | null;
  provider?: string | null;
};

/** Vue prête à rendre : la page ne décide plus rien elle-même. */
export type PaymentReturnView = {
  outcome: PaymentOutcome;
  channel: PaymentChannel;
  title: string;
  message: string;
  detail: string;
  /** Libellé de la référence, adapté au canal. */
  referenceLabel: string;
  /** Référence affichable — « — » quand le prestataire n'en a pas fourni. */
  reference: string;
  /** Un échec ne promet jamais de licence. */
  promisesLicence: boolean;
};

/** Aucune donnée de paiement disponible : on l'affiche comme une absence. */
export const MISSING_PAYMENT_DATA = "—";

const SUCCESS_STATUSES = new Set(["success", "succeeded", "paid", "complete", "completed"]);
const FAILURE_STATUSES = new Set([
  "failure",
  "failed",
  "error",
  "declined",
  "cancel",
  "canceled",
  "cancelled",
  "refused",
  "rejected",
]);

const CARD_PROVIDERS = new Set([
  "card",
  "carte",
  "carte-bancaire",
  "carte_bancaire",
  "cb",
  "visa",
  "mastercard",
  "stripe",
  "lemonsqueezy",
  "lemon-squeezy",
  "lemon_squeezy",
]);

const MOBILE_MONEY_PROVIDERS = new Set([
  "mobile-money",
  "mobile_money",
  "mobilemoney",
  "mvola",
  "orange",
  "orange-money",
  "airtel",
  "ariary",
  "ariary-net",
]);

/**
 * Canal depuis le paramètre `provider`, par liste explicite.
 *
 * Une liste fermée (et non un `includes("card")`) évite qu'un `provider` fantaisiste
 * fasse promettre « carte » : seul un prestataire connu change le texte.
 */
export function resolvePaymentChannel(provider: string | null | undefined): PaymentChannel {
  const code = (provider ?? "").trim().toLowerCase();
  if (CARD_PROVIDERS.has(code)) return "card";
  if (MOBILE_MONEY_PROVIDERS.has(code)) return "mobile-money";
  // Absent ou inconnu ⇒ Mobile Money : c'est le seul canal historique de cette
  // page, et annoncer « carte » à quelqu'un qui a payé en Mobile Money serait
  // une invention. Le texte reste alors celui d'avant.
  return "mobile-money";
}

/** Issue depuis le paramètre `status` (`null`/inconnu ⇒ paiement en cours). */
export function resolvePaymentOutcome(status: string | null | undefined): PaymentOutcome {
  const code = (status ?? "").trim().toLowerCase();
  if (SUCCESS_STATUSES.has(code)) return "success";
  if (FAILURE_STATUSES.has(code)) return "failure";
  return "pending";
}

/** Référence affichable : jamais de chaîne vide ni de `undefined` à l'écran. */
export function paymentReference(paymentId: string | null | undefined): string {
  const value = (paymentId ?? "").trim();
  return value === "" ? MISSING_PAYMENT_DATA : value;
}

/**
 * Construit la vue de la page de retour.
 *
 * Invariant vérifié par les tests : `promisesLicence` est faux dès que l'issue
 * est un échec — un message ne doit jamais laisser croire qu'une licence arrive
 * alors que le paiement n'a pas abouti.
 */
export function describePaymentReturn(search: PaymentReturnSearch): PaymentReturnView {
  const channel = resolvePaymentChannel(search.provider);
  const outcome = resolvePaymentOutcome(search.status);
  const reference = paymentReference(search.payment_id);
  const referenceLabel = channel === "card" ? "Référence du paiement" : "Référence Ariari";

  if (outcome === "failure") {
    return {
      outcome,
      channel,
      title: "Paiement non confirmé",
      message:
        "Le paiement n'a pas abouti. Aucune licence n'a été créée pour cette tentative.",
      detail:
        "Si un montant a été débité, écrivez-nous depuis la page Contact avec la référence ci-dessous : nous vérifierons la transaction avant toute nouvelle tentative.",
      referenceLabel,
      reference,
      promisesLicence: false,
    };
  }

  if (outcome === "success" && channel === "card") {
    return {
      outcome,
      channel,
      title: "Paiement reçu par carte 🎉",
      message: "Paiement reçu par carte. La licence est en cours d'activation.",
      detail:
        "L'activation se fait en quelques secondes : inutile de payer une seconde fois. La licence apparaîtra dans « Mes achats ».",
      referenceLabel,
      reference,
      promisesLicence: true,
    };
  }

  if (outcome === "success") {
    // Texte historique de la page Mobile Money : conservé à l'identique.
    return {
      outcome,
      channel,
      title: "Paiement reçu 🎉",
      message: "Ton paiement Mobile Money a été reçu. La licence est en cours de création.",
      detail: "Le statut sera mis à jour dans quelques secondes.",
      referenceLabel,
      reference,
      promisesLicence: true,
    };
  }

  return {
    outcome,
    channel,
    title: "Paiement en cours",
    message:
      "Si tu as payé, la confirmation arrive. Le statut sera mis à jour dans quelques secondes.",
    detail:
      channel === "card"
        ? "L'activation d'un paiement par carte prend quelques secondes après la confirmation du prestataire."
        : "La confirmation Mobile Money peut prendre quelques minutes selon l'opérateur.",
    referenceLabel,
    reference,
    promisesLicence: false,
  };
}
