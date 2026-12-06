import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { createHash, randomBytes } from "node:crypto";
import { getSql } from "@/lib/db";

/**
 * Admin authorization for every licence read and mutation. Delegates to the
 * shared guard so the comparison stays length-blind (no timing oracle) and
 * attempts are throttled on the TRUSTED client IP: the previous
 * `adminKey !== expected` was an unthrottled, character-by-character
 * comparison of the single shared admin password.
 */
async function assertAdmin(adminKey: string): Promise<string> {
  const { requireAdminKey } = await import("@/lib/security/admin-auth.server");
  const { actor } = await requireAdminKey(adminKey, "admin-licences", 60, 60_000);
  return actor;
}

export type AdminLicenseStatus = "pending" | "active" | "expired" | "revoked";

export type AdminLicense = {
  id: string;
  optimusId: string;
  product: string;
  status: AdminLicenseStatus;
  createdAt: number;
  activatedAt: number | null;
  expiresAt: number | null;
  revokedAt: number | null;
  deviceId: string | null;
  keyPrefix: string;
  /** Commande d'origine si la licence a été créée par une livraison. */
  purchaseReference: string | null;
};

type Row = {
  id: string;
  key_hash: string;
  optimus_id: string;
  device_id: string | null;
  product: string;
  expires_at: string | Date | null;
  activated_at: string | Date | null;
  revoked_at: string | Date | null;
  created_at: string | Date;
  purchase_reference: string | null;
};

function toMs(v: string | Date | null): number | null {
  if (!v) return null;
  return new Date(v).getTime();
}

function computeStatus(row: Row): AdminLicenseStatus {
  if (row.revoked_at) return "revoked";
  if (!row.activated_at) return "pending";
  if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) return "expired";
  return "active";
}

function toAdminLicense(row: Row): AdminLicense {
  return {
    id: row.id,
    optimusId: row.optimus_id,
    product: row.product,
    status: computeStatus(row),
    createdAt: toMs(row.created_at) ?? 0,
    activatedAt: toMs(row.activated_at),
    expiresAt: toMs(row.expires_at),
    revokedAt: toMs(row.revoked_at),
    deviceId: row.device_id,
    keyPrefix: row.key_hash.slice(0, 10),
    purchaseReference: row.purchase_reference,
  };
}

export const listActivationKeysForAdmin = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z.object({
      adminKey: z.string().min(1),
      filter: z.enum(["all", "pending", "active", "expired", "revoked"]).default("all"),
      limit: z.number().int().min(1).max(500).default(150),
      /** Recherche par identifiant Optimus ou par uuid de licence. */
      search: z.string().trim().max(120).optional(),
    }).parse(data),
  )
  .handler(async ({ data }) => {
    await assertAdmin(data.adminKey);
    const sql = await getSql();
    const search = data.search?.trim() ?? "";
    const pattern = search.length > 0 ? `%${search}%` : null;
    const rows = (await sql.query(
      `SELECT id, key_hash, optimus_id, device_id, product, expires_at,
              activated_at, revoked_at, created_at, purchase_reference
         FROM activation_keys
        WHERE ($2::text IS NULL OR optimus_id ILIKE $2 OR id::text ILIKE $2)
        ORDER BY created_at DESC
        LIMIT $1`,
      [data.limit, pattern],
    )) as Row[];
    const all = rows.map(toAdminLicense);
    return data.filter === "all" ? all : all.filter((l) => l.status === data.filter);
  });

export const issueLicense = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z.object({
      adminKey: z.string().min(1),
      optimusId: z.string().regex(/^OM-[A-F0-9]{8}$/),
      days: z.number().int().min(1).max(730),
      product: z.string().regex(/^[A-Z][A-Z0-9_]{2,63}$/).default("OPTIMUS_PRO"),
    }).parse(data),
  )
  .handler(async ({ data }) => {
    const actor = await assertAdmin(data.adminKey);
    const sql = await getSql();
    const raw = (randomBytes(12).toString("hex").toUpperCase().match(/.{1,4}/g) ?? []) as string[];
    const key = "OPT-" + raw.join("-");
    const hash = createHash("sha256").update(key, "utf8").digest("hex");
    const expires = new Date(Date.now() + data.days * 86400000).toISOString();
    const rows = await sql.query<{ id: string }>(
      "INSERT INTO activation_keys (key_hash, optimus_id, product, expires_at) VALUES ($1,$2,$3,$4) RETURNING id",
      [hash, data.optimusId, data.product, expires],
    );
    const { recordAdminAction } = await import("@/lib/admin/audit.server");
    await recordAdminAction(sql, {
      actor,
      action: "licence.issue",
      objectType: "activation_key",
      objectId: rows[0]?.id ?? data.optimusId,
      result: "success",
      metadata: { optimusId: data.optimusId, days: data.days, product: data.product },
    });
    return { key, optimusId: data.optimusId, days: data.days };
  });

export const revokeLicense = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z.object({
      adminKey: z.string().min(1),
      id: z.string().uuid(),
    }).parse(data),
  )
  .handler(async ({ data }) => {
    const actor = await assertAdmin(data.adminKey);
    const sql = await getSql();
    const rows = await sql.query<{ id: string }>(
      "UPDATE activation_keys SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL RETURNING id",
      [data.id],
    );
    if (!rows[0]) throw new Error("Licence introuvable ou déjà révoquée.");
    const { recordAdminAction } = await import("@/lib/admin/audit.server");
    await recordAdminAction(sql, {
      actor,
      action: "licence.revoke",
      objectType: "activation_key",
      objectId: data.id,
      result: "success",
    });
    return { ok: true };
  });
