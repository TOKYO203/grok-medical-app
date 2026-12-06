import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { REPORT_ISSUE_LABEL } from "@/lib/content-reports";
import {
  buildAdminOverview,
  LICENCE_SOON_DAYS,
  type AdminOverview,
  type OverviewLicenceInput,
  type OverviewPurchaseInput,
  type OverviewReportInput,
  type StatusCount,
} from "@/lib/admin/overview-model";

/**
 * Agrégats du cockpit `/admin`.
 *
 * Sécurité : `requireAdminKey` est appelé AVANT toute requête SQL. C'est le
 * même garde que `/admin-reports` et `/admin-licences` (mot de passe partagé
 * ou jeton de session HMAC), pas un second système d'authentification.
 *
 * Ce que la réponse ne contient jamais : digest de preuve, référence de
 * transaction, clé de licence, hash, identifiant d'appareil, secret. Seuls
 * des compteurs, des libellés et des liens internes sortent d'ici.
 */

const overviewSchema = z.object({
  adminKey: z.string().min(1).max(200),
});

type PurchaseQueueRow = {
  reference: string;
  status: string;
  label: string;
  amount: number | string;
  currency: string | null;
  payment_provider: string | null;
  created_at: string | Date;
  updated_at: string | Date;
  payment_submitted_at: string | Date | null;
  payment_verified_at: string | Date | null;
};

type ReportQueueRow = {
  id: string;
  label: string;
  issue_type: string;
  created_at: string | Date;
};

type LicenceQueueRow = {
  id: string;
  optimus_id: string;
  expires_at: string | Date;
  purchase_reference: string | null;
};

function toMs(value: string | Date | null | undefined): number | null {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  const time = parsed.getTime();
  return Number.isNaN(time) ? null : time;
}

function toStatusCounts(
  rows: Array<{ status: string; count: number | string }>,
): StatusCount[] {
  return rows.map((row) => ({ status: row.status, count: Number(row.count) }));
}

export const getAdminOverview = createServerFn({ method: "POST" })
  .validator(overviewSchema)
  .handler(async ({ data }): Promise<AdminOverview> => {
    const { requireAdminKey } = await import("@/lib/security/admin-auth.server");
    await requireAdminKey(data.adminKey, "admin-overview", 60, 60_000);

    const { getSql } = await import("@/lib/db");
    const sql = await getSql();

    const [purchaseCounts, reportCounts, licenceCounts, purchaseRows, reportRows, licenceRows] =
      await Promise.all([
        sql.query<{ status: string; count: number | string }>(
          `select status, count(*)::int as count
             from purchase_orders
            group by status`,
        ),
        sql.query<{ status: string; count: number | string }>(
          `select status, count(*)::int as count
             from content_reports
            group by status`,
        ),
        sql.query<{ expired: number | string; expiring_soon: number | string }>(
          `select
             count(*) filter (where expires_at < now())::int as expired,
             count(*) filter (where expires_at >= now())::int as expiring_soon
           from activation_keys
          where revoked_at is null
            and activated_at is not null
            and expires_at is not null
            and expires_at <= now() + ($1::int * interval '1 day')`,
          [LICENCE_SOON_DAYS],
        ),
        sql.query<PurchaseQueueRow>(
          `select reference, status, label, amount, currency, payment_provider,
                  created_at, updated_at, payment_submitted_at, payment_verified_at
             from purchase_orders
            where status in ('verification_pending', 'payment_verified')
            order by coalesce(payment_submitted_at, updated_at, created_at) asc
            limit 60`,
        ),
        sql.query<ReportQueueRow>(
          `select id, label, issue_type, created_at
             from content_reports
            where status = 'new'
            order by created_at asc
            limit 60`,
        ),
        sql.query<LicenceQueueRow>(
          `select id, optimus_id, expires_at, purchase_reference
             from activation_keys
            where revoked_at is null
              and activated_at is not null
              and expires_at is not null
              and expires_at <= now() + ($1::int * interval '1 day')
            order by expires_at asc
            limit 60`,
          [LICENCE_SOON_DAYS],
        ),
      ]);

    const purchases: OverviewPurchaseInput[] = purchaseRows.map((row) => ({
      reference: row.reference,
      status: row.status,
      label: row.label,
      amount: Number(row.amount),
      currency: row.currency,
      paymentProvider: row.payment_provider,
      createdAt: toMs(row.created_at) ?? 0,
      // `payment_submitted_at` n'est pas alimenté aujourd'hui : on retombe sur
      // la dernière transition serveur, qui EST le passage en vérification.
      submittedAt:
        toMs(row.payment_submitted_at) ??
        (row.status === "verification_pending" ? toMs(row.updated_at) : null),
      verifiedAt: toMs(row.payment_verified_at),
    }));

    const reports: OverviewReportInput[] = reportRows.map((row) => ({
      id: row.id,
      label: row.label,
      issueLabel: REPORT_ISSUE_LABEL[row.issue_type as keyof typeof REPORT_ISSUE_LABEL] ?? row.issue_type,
      createdAt: toMs(row.created_at) ?? 0,
    }));

    const licences: OverviewLicenceInput[] = licenceRows.map((row) => ({
      id: row.id,
      optimusId: row.optimus_id,
      expiresAt: toMs(row.expires_at) ?? 0,
      purchaseReference: row.purchase_reference,
    }));

    return buildAdminOverview({
      purchaseStatusCounts: toStatusCounts(purchaseCounts),
      reportStatusCounts: toStatusCounts(reportCounts),
      licenceExpired: Number(licenceCounts[0]?.expired ?? 0),
      licenceExpiringSoon: Number(licenceCounts[0]?.expiring_soon ?? 0),
      purchases,
      reports,
      licences,
    });
  });
