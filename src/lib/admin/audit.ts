import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type AdminActionMetadata = Record<string, string | number | boolean | null>;

export type AdminAction = {
  id: string;
  actor: string;
  action: string;
  objectType: string;
  objectId: string;
  result: "success" | "error";
  metadata: AdminActionMetadata;
  createdAt: number;
};

type AdminActionRow = {
  id: string | number;
  actor: string;
  action: string;
  object_type: string;
  object_id: string;
  result: "success" | "error";
  metadata: Record<string, unknown> | null;
  created_at: string | Date;
};

const listSchema = z.object({
  adminKey: z.string().min(1).max(200),
  limit: z.number().int().min(1).max(200).default(100),
});

/**
 * Dernières actions du back-office. Lecture protégée par la même session admin
 * que les autres pages ; aucune donnée sensible n'est renvoyée (pas de clé, pas
 * d'URL signée, pas de digest).
 */
export const listAdminActions = createServerFn({ method: "POST" })
  .validator(listSchema)
  .handler(async ({ data }): Promise<AdminAction[]> => {
    const { requireAdminKey } = await import("@/lib/security/admin-auth.server");
    await requireAdminKey(data.adminKey, "admin-journal", 60, 60_000);

    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const rows = await sql.query<AdminActionRow>(
      `select id::text as id, actor, action, object_type, object_id, result, metadata, created_at
         from backoffice_audit_log
        order by created_at desc, id desc
        limit $1`,
      [data.limit],
    );

    return rows.map((row) => ({
      id: String(row.id),
      actor: row.actor,
      action: row.action,
      objectType: row.object_type,
      objectId: row.object_id,
      result: row.result,
      metadata: (row.metadata ?? {}) as AdminActionMetadata,
      createdAt: new Date(row.created_at).getTime(),
    }));
  });
