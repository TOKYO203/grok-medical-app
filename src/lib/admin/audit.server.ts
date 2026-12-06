import type { Sql } from "@/lib/db";

/**
 * Écriture du journal d'audit — serveur uniquement.
 *
 * `recordAdminAction` ne doit JAMAIS recevoir de secret, de clé de licence, de
 * digest de preuve ou d'URL signée : uniquement des identifiants opaques et des
 * métadonnées utiles à la relecture.
 */

export type RecordAdminActionInput = {
  actor: string;
  action: string;
  objectType: string;
  objectId: string;
  result: "success" | "error";
  metadata?: Record<string, unknown>;
};

export async function recordAdminAction(
  sql: Sql,
  input: RecordAdminActionInput,
): Promise<void> {
  const actor = input.actor.trim().slice(0, 320) || "admin-password";
  await sql.query(
    `insert into backoffice_audit_log (actor, action, object_type, object_id, result, metadata)
     values ($1, $2, $3, $4, $5, $6::jsonb)`,
    [
      actor,
      input.action.slice(0, 120),
      input.objectType.slice(0, 80),
      String(input.objectId).slice(0, 200),
      input.result,
      JSON.stringify(input.metadata ?? {}),
    ],
  );
}
