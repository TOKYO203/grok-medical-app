import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { REPORT_ISSUE_LABEL, type ReportIssue } from "@/lib/content-reports";

/**
 * Admin authorization for the moderation queue. Delegates to the shared guard:
 * length-blind comparison (no timing oracle) plus throttling on the TRUSTED
 * client IP, so the single admin password cannot be guessed at wire speed.
 */
async function assertAdmin(adminKey: string): Promise<string> {
  const { requireAdminKey } = await import("@/lib/security/admin-auth.server");
  const { actor } = await requireAdminKey(adminKey, "admin-reports", 60, 60_000);
  return actor;
}

export type ContentReportStatus = "new" | "reviewing" | "resolved" | "rejected";

export type AdminContentReport = {
  id: string;
  userId: string;
  contentType: "question" | "deck" | "clinical_case";
  contentId: string;
  deckId: string | null;
  deckVersion: string | null;
  label: string;
  issue: ReportIssue;
  issueLabel: string;
  details: string;
  location: string;
  status: ContentReportStatus;
  createdAt: number;
  resolvedAt: number | null;
};

type ReportRow = {
  id: string;
  user_id: string;
  content_type: "question" | "deck" | "clinical_case";
  content_id: string;
  deck_id: string | null;
  deck_version: string | null;
  label: string;
  issue_type: ReportIssue;
  details: string;
  location: string;
  status: ContentReportStatus;
  created_at: string | Date;
  resolved_at: string | Date | null;
};

function toAdminReport(row: ReportRow): AdminContentReport {
  return {
    id: row.id,
    userId: row.user_id,
    contentType: row.content_type,
    contentId: row.content_id,
    deckId: row.deck_id,
    deckVersion: row.deck_version,
    label: row.label,
    issue: row.issue_type,
    issueLabel: REPORT_ISSUE_LABEL[row.issue_type] ?? row.issue_type,
    details: row.details,
    location: row.location,
    status: row.status,
    createdAt: new Date(row.created_at).getTime(),
    resolvedAt: row.resolved_at ? new Date(row.resolved_at).getTime() : null,
  };
}

const listSchema = z.object({
  adminKey: z.string().min(1).max(200),
  status: z.enum(["new", "reviewing", "resolved", "rejected", "all"]).optional(),
});

export const listContentReportsForAdmin = createServerFn({ method: "POST" })
  .validator(listSchema)
  .handler(async ({ data }) => {
    await assertAdmin(data.adminKey);

    const { getSql } = await import("@/lib/db");
    const sql = await getSql();

    const rows = data.status && data.status !== "all"
      ? await sql<ReportRow>`
          select * from content_reports
          where status = ${data.status}
          order by created_at desc
          limit 200
        `
      : await sql<ReportRow>`
          select * from content_reports
          order by created_at desc
          limit 200
        `;

    return rows.map(toAdminReport);
  });

const reviewSchema = z.object({
  adminKey: z.string().min(1).max(200),
  id: z.string().uuid(),
  status: z.enum(["new", "reviewing", "resolved", "rejected"]),
});

export const reviewContentReport = createServerFn({ method: "POST" })
  .validator(reviewSchema)
  .handler(async ({ data }) => {
    const actor = await assertAdmin(data.adminKey);

    const { getSql } = await import("@/lib/db");
    const sql = await getSql();

    const rows = await sql<ReportRow>`
      update content_reports
         set status = ${data.status},
             resolved_at = case when ${data.status} in ('resolved', 'rejected') then now() else null end
       where id = ${data.id}
       returning *
    `;

    const row = rows[0];
    if (!row) throw new Error("Signalement introuvable.");
    const { recordAdminAction } = await import("@/lib/admin/audit.server");
    await recordAdminAction(sql, {
      actor,
      action: "report.status",
      objectType: "content_report",
      objectId: row.id,
      result: "success",
      metadata: { status: data.status },
    });
    return toAdminReport(row);
  });


const verifySchema = z.object({
  adminKey: z.string().min(1).max(200),
});

export const verifyAdminKey = createServerFn({ method: "POST" })
  .validator(verifySchema)
  .handler(async ({ data }) => {
    const { adminSecretMatches, enforceAdminAttempt, verifyAdminSessionToken } = await import(
      "@/lib/security/admin-auth.server"
    );
    await enforceAdminAttempt("admin-verify-key", 10, 5 * 60_000);
    // Comme `requireAdminKey` : le navigateur stocke désormais le jeton de
    // session HMAC (plus le mot de passe), donc les deux preuves sont admises
    // sous le même throttle, et la valeur testée n'est jamais journalisée.
    return {
      valid: verifyAdminSessionToken(data.adminKey) || adminSecretMatches(data.adminKey),
    };
  });
