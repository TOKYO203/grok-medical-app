/**
 * Modèle pur du cockpit `/admin`.
 *
 * Aucune dépendance serveur : ce module transforme des agrégats réellement
 * lus en base en compteurs, file « À traiter » et libellés. Il est testé
 * directement (compteurs, tri, états vides) sans base ni réseau.
 *
 * Les URL qu'il produit ne contiennent que des filtres internes : jamais de
 * référence de commande, de digest, de preuve ou de secret.
 */

export type AdminOverviewCounts = {
  paymentsToVerify: number;
  ordersToDeliver: number;
  newReports: number;
  licencesExpired: number;
  licencesExpiringSoon: number;
};

export type AdminWorkDomain = "paiement" | "livraison" | "signalement" | "licence";

export type AdminWorkItem = {
  /** Identifiant interne stable (référence, uuid). Jamais affiché en entier. */
  id: string;
  domain: AdminWorkDomain;
  title: string;
  detail: string;
  /** Horodatage de référence, en millisecondes. */
  since: number;
  /** Lien interne vers l'action existante, filtre compris. */
  href: string;
  urgent: boolean;
};

export type AdminOverview = {
  counts: AdminOverviewCounts;
  queue: AdminWorkItem[];
  generatedAt: number;
  /** Limites connues de l'outil, dites à l'opérateur. */
  warnings: string[];
};

export type StatusCount = { status: string; count: number };

export type OverviewPurchaseInput = {
  reference: string;
  status: string;
  label: string;
  amount: number;
  currency: string | null;
  paymentProvider: string | null;
  createdAt: number;
  submittedAt: number | null;
  verifiedAt: number | null;
};

export type OverviewReportInput = {
  id: string;
  label: string;
  issueLabel: string;
  createdAt: number;
};

export type OverviewLicenceInput = {
  id: string;
  optimusId: string;
  expiresAt: number;
  purchaseReference: string | null;
};

export type OverviewInput = {
  purchaseStatusCounts: StatusCount[];
  reportStatusCounts: StatusCount[];
  licenceExpired: number;
  licenceExpiringSoon: number;
  purchases: OverviewPurchaseInput[];
  reports: OverviewReportInput[];
  licences: OverviewLicenceInput[];
  now?: number;
};

/** Fenêtre « expirant bientôt » : 14 jours, alignée sur l'UI des licences. */
export const LICENCE_SOON_DAYS = 14;

const MS_PER_DAY = 86_400_000;

function countStatus(rows: StatusCount[], status: string): number {
  const row = rows.find((entry) => entry.status === status);
  return row ? Number(row.count) : 0;
}

function money(amount: number, currency: string | null): string {
  const value = Number.isFinite(amount) ? amount.toLocaleString("fr-FR") : "—";
  if (!currency) return `${value} Ar`;
  return `${value} ${currency}`;
}

function shortRef(reference: string): string {
  return reference.length > 14 ? `${reference.slice(0, 14)}…` : reference;
}

export function buildAdminOverview(input: OverviewInput): AdminOverview {
  const now = input.now ?? Date.now();
  const counts: AdminOverviewCounts = {
    paymentsToVerify: countStatus(input.purchaseStatusCounts, "verification_pending"),
    ordersToDeliver: countStatus(input.purchaseStatusCounts, "payment_verified"),
    newReports: countStatus(input.reportStatusCounts, "new"),
    licencesExpired: input.licenceExpired,
    licencesExpiringSoon: input.licenceExpiringSoon,
  };

  const queue: AdminWorkItem[] = [];

  for (const purchase of input.purchases) {
    if (purchase.status === "verification_pending") {
      queue.push({
        id: `paiement-${shortRef(purchase.reference)}`,
        domain: "paiement",
        title: `Paiement à vérifier · ${shortRef(purchase.reference)}`,
        detail: `${purchase.label} · ${money(purchase.amount, purchase.currency)} · ${
          purchase.paymentProvider ?? "opérateur inconnu"
        }`,
        since: purchase.submittedAt ?? purchase.createdAt,
        href: "/admin-achats?status=verification_pending",
        urgent: now - (purchase.submittedAt ?? purchase.createdAt) > 2 * MS_PER_DAY,
      });
    }
    if (purchase.status === "payment_verified") {
      queue.push({
        id: `livraison-${shortRef(purchase.reference)}`,
        domain: "livraison",
        title: `Commande payée à livrer · ${shortRef(purchase.reference)}`,
        detail: `${purchase.label} · ${money(purchase.amount, purchase.currency)}`,
        since: purchase.verifiedAt ?? purchase.createdAt,
        href: "/admin-achats?status=payment_verified",
        urgent: now - (purchase.verifiedAt ?? purchase.createdAt) > 2 * MS_PER_DAY,
      });
    }
  }

  for (const report of input.reports) {
    queue.push({
      id: `signalement-${report.id.slice(0, 8)}`,
      domain: "signalement",
      title: `Signalement nouveau · ${report.issueLabel}`,
      detail: report.label,
      since: report.createdAt,
      href: "/admin-reports?status=new",
      urgent: now - report.createdAt > 2 * MS_PER_DAY,
    });
  }

  for (const licence of input.licences) {
    const expired = licence.expiresAt <= now;
    queue.push({
      id: `licence-${licence.id.slice(0, 8)}`,
      domain: "licence",
      title: `${expired ? "Licence expirée" : "Licence bientôt expirée"} · ${licence.optimusId}`,
      detail: licence.purchaseReference
        ? `Commande liée · ${shortRef(licence.purchaseReference)}`
        : "Aucune commande liée en base",
      since: licence.expiresAt,
      href: expired
        ? "/admin-licences?filter=expired"
        : "/admin-licences?filter=expiring",
      urgent: expired,
    });
  }

  // Du plus ancien au plus récent : ce qui traîne depuis le plus longtemps
  // remonte en premier. À horodatage égal, ordre stable par domaine puis id.
  queue.sort((a, b) => {
    if (a.since !== b.since) return a.since - b.since;
    if (a.domain !== b.domain) return a.domain.localeCompare(b.domain);
    return a.id.localeCompare(b.id);
  });

  return {
    counts,
    queue: queue.slice(0, 60),
    generatedAt: now,
    warnings: [
      "La preuve de paiement n'est pas consultable dans l'application : seul un digest SHA-256 et une référence de transaction sont enregistrés.",
      "Les signalements et les licences n'enregistrent pas encore l'auteur de l'action : le mot de passe administrateur est partagé.",
      "Un opérateur « mot de passe seul » peut lire les compteurs mais ne peut pas agir sur un achat (identité opérateur requise).",
    ],
  };
}

/** Nombre d'éléments réellement actionnables, tous domaines confondus. */
export function actionableCount(counts: AdminOverviewCounts): number {
  return (
    counts.paymentsToVerify +
    counts.ordersToDeliver +
    counts.newReports +
    counts.licencesExpired +
    counts.licencesExpiringSoon
  );
}

export function emptyCounts(): AdminOverviewCounts {
  return {
    paymentsToVerify: 0,
    ordersToDeliver: 0,
    newReports: 0,
    licencesExpired: 0,
    licencesExpiringSoon: 0,
  };
}
