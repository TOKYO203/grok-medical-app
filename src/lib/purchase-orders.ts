import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  billingIntervalForAmount,
  licenseExpiryFor,
  normalizePremiumOrderInput,
  orderAmount,
  orderLabel,
  orderProduct,
  PURCHASE_REFERENCE_PATTERN,
  type OrderSpecialty,
  type PremiumOffer,
  type PremiumOrder,
  type PremiumPurchase,
  type PurchaseStatus,
} from "@/content/purchase-order";
import type { BillingInterval } from "@/content/international";
import type { LicenseReceipt } from "@/core/types";
import { authMiddleware } from "@/lib/auth/middleware";
import { writePurchaseLicence } from "@/lib/purchase-licence";
import type {
  AdminPurchaseOrder,
  PremiumPaymentInstructions,
} from "@/features/purchase/shared";
import {
  discardableKeyHash,
  ownedPurchase,
  paymentConfiguration,
  purchaseAdmins,
  purchaseByReference,
  normalizePaymentReference,
  toIsoOrNull,
  toPurchase,
} from "@/features/purchase/shared";

/**
 * Autorise une action d'administration sur les achats.
 *
 * Deux preuves acceptées, jamais confondues :
 *   1. la session admin du back-office (`adminKey` = jeton HMAC vérifié) —
 *      c'est le chemin normal de `/admin` et `/admin-achats` ;
 *   2. l'ancien chemin Better Auth : `PURCHASE_ADMIN_USER_IDS`.
 *
 * L'acteur inscrit dans `purchase_order_events` est le vrai `user_id` quand il
 * existe ; pour la session partagée, c'est `admin-session` (pas d'identité
 * nominative tant que le modèle `is_admin` n'est pas déployé).
 */
async function assertPurchaseOperator(adminKey?: string): Promise<string> {
  if (adminKey && adminKey.trim().length > 0) {
    const { requireAdminKey } = await import("@/lib/security/admin-auth.server");
    const { actor } = await requireAdminKey(adminKey.trim(), "admin-purchases", 60, 60_000);
    return actor;
  }
  const { requireUserId } = await import("@/lib/auth/verify.server");
  const userId = await requireUserId();
  if (!purchaseAdmins().has(userId)) throw new Error("Forbidden");
  return userId;
}

const specialtySchema = z.enum([
  "neurologie",
  "cardiologie",
  "infectiologie",
  "urgences",
  "dermatologie",
]);

/** Aligné sur `PURCHASE_REFERENCE_PATTERN` (domaine) : une seule vérité. */
const referenceSchema = z.string().regex(PURCHASE_REFERENCE_PATTERN);

/**
 * Entrée de création volontairement TOLÉRANTE sur `specialty` / `deckNumber` :
 * un abonnement n'en a pas besoin, mais le client déjà déployé les envoie
 * toujours. La forme canonique est décidée par `normalizePremiumOrderInput()`
 * (côté serveur) — jamais par le client.
 *
 * `interval` est OPTIONNEL (défaut trimestre) : un client qui ne connaît pas
 * encore le mensuel continue d'acheter l'offre phare à 35 000 Ar.
 */
const createSchema = z.object({
  clientRequestId: z.string().uuid(),
  offer: z.enum(["deck", "specialty", "subscription"]),
  specialty: specialtySchema.optional(),
  deckNumber: z.number().int().min(1).max(10).optional(),
  interval: z.enum(["month", "quarter"]).optional(),
});

const clientStatusSchema = z.enum([
  "instructions_requested",
  "proof_ready",
  "verification_pending",
]);

const advanceSchema = z.object({
  reference: referenceSchema,
  status: clientStatusSchema,
  proofAttached: z.boolean().optional(),
  proofDigest: z.string().regex(/^[a-f0-9]{64}$/i).optional(),
  paymentReference: z.string().trim().min(6).max(120).optional(),
  device: z
    .object({
      deviceId: z.string().regex(/^[a-f0-9]{12}$/i),
      deviceKeyId: z.string().trim().min(8).max(180),
      publicKey: z.string().trim().min(64).max(12_000),
    })
    .optional(),
});

const instructionsSchema = z.object({ reference: referenceSchema });

const adminDecisionSchema = z.object({
  reference: referenceSchema,
  decision: z.enum(["payment_verified", "delivered", "rejected", "refunded"]),
  note: z.string().trim().max(2_000).optional(),
  adminKey: z.string().min(1).max(200).optional(),
});

type PurchaseRow = {
  reference: string;
  user_id: string;
  optimus_id: string;
  offer: PremiumOffer;
  specialty: OrderSpecialty;
  deck_number: number;
  product: string;
  label: string;
  amount: number;
  status: PurchaseStatus;
  proof_attached: boolean;
  created_at: string | Date;
  updated_at: string | Date;
  device_id: string | null;
  device_key_id: string | null;
  device_public_key: string | null;
  payment_provider: string | null;
  payment_reference: string | null;
  proof_digest: string | null;
  payment_submitted_at?: string | Date | null;
  proof_object_path?: string | null;
  /** Devise ISO 4217 de `amount` (unité mineure pour EUR). */
  currency?: string | null;
};

// Re-export des types pour les consommateurs existants (facade)
export type { PremiumPaymentInstructions, AdminPurchaseOrder };

async function createPurchaseOrderInternal(
  userId: string,
  data: {
    clientRequestId: string;
    offer: PremiumOffer;
    specialty?: string;
    deckNumber?: number;
    interval?: BillingInterval;
  },
): Promise<PremiumPurchase> {
  const { createClient } = await import("@supabase/supabase-js");
  const { mergedServerEnv, resolveSupabaseServiceKey, resolveSupabaseUrl } = await import("@/server/supabase-env.server");
  const env = mergedServerEnv(process.env);
  const url = resolveSupabaseUrl(env);
  const key = resolveSupabaseServiceKey(env);
  if (!url || !key) throw new Error("Supabase non configuré");
  const normalized = normalizePremiumOrderInput({
    offer: data.offer,
    specialty: data.specialty,
    deckNumber: data.deckNumber,
    interval: data.interval,
  });
  const order: PremiumOrder = {
    reference: "TEMP",
    offer: normalized.offer,
    specialty: normalized.specialty,
    deckNumber: normalized.deckNumber,
    // Cadence NON persistée (aucune colonne, aucune migration au Lot 1) : elle
    // ne sert qu'à facturer le bon montant (15 000 vs 35 000 Ar).
    interval: normalized.interval,
  };
  const product = orderProduct(order);
  const label = orderLabel(order);
  const amount = orderAmount(order);
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: row, error } = await supabase.rpc("create_premium_purchase_order", {
    p_user_id: userId, p_client_request_id: data.clientRequestId, p_optimus_id: userId,
    p_offer: normalized.offer, p_specialty: normalized.specialty, p_deck_number: normalized.deckNumber,
    p_product: product, p_label: label, p_amount: amount, p_currency: "MGA",
  });
  if (error || !row) throw new Error("La commande n'a pas pu être créée: " + (error?.message || "unknown"));
  if (row.product !== product) throw new Error("Cette demande idempotente correspond déjà à une autre offre.");
  return toPurchase(row as PurchaseRow);
}
export const createPremiumPurchaseOrder = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(createSchema)
  .handler(async ({ data, context }) => createPurchaseOrderInternal(context.userId, data));

export const listPremiumPurchaseOrders = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const rows = await sql.query<PurchaseRow>(
      `select * from purchase_orders
       where user_id = $1
       order by updated_at desc
       limit 500`,
      [context.userId],
    );
    return rows.map(toPurchase);
  });

export const getPremiumPaymentInstructions = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(instructionsSchema)
  .handler(async ({ data, context }) => {
    const { createClient } = await import("@supabase/supabase-js");
    const { mergedServerEnv, resolveSupabaseServiceKey, resolveSupabaseUrl } = await import("@/server/supabase-env.server");
    const env = mergedServerEnv(process.env);
    const url = resolveSupabaseUrl(env);
    const key = resolveSupabaseServiceKey(env);
    if (!url || !key) throw new Error("Supabase non configuré");
    const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: row, error } = await supabase.rpc("get_premium_purchase_order", { p_user_id: context.userId, p_reference: data.reference });
    if (error || !row) throw new Error("Commande introuvable.");
    let current = row as PurchaseRow;
    if (["delivered", "rejected", "refunded"].includes(current.status)) throw new Error("Cette commande est déjà clôturée.");
    const config = paymentConfiguration();
    const instructions: PremiumPaymentInstructions = { ...config, amount: Number(current.amount), orderReference: current.reference, product: current.product };
    if (!config.configured) return { purchase: toPurchase(current), instructions };
    if (current.status === "created") {
      const { data: updated, error: updErr } = await supabase.rpc("advance_premium_purchase_order", { p_user_id: context.userId, p_reference: data.reference, p_new_status: "instructions_requested" });
      if (updErr || !updated) throw new Error("Impossible de préparer les instructions.");
      current = updated as PurchaseRow;
    }
    return { purchase: toPurchase(current), instructions };
  });

export const advancePremiumPurchaseOrder = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(advanceSchema)
  .handler(async ({ data, context }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const current = await ownedPurchase(sql, data.reference, context.userId);
    if (!current) throw new Error("Commande introuvable.");

    const event = async (metadata: Record<string, unknown>) => {
      await sql.query(
        `insert into purchase_order_events (reference, actor_user_id, event_type, metadata)
         values ($1, $2, $3, $4::jsonb)`,
        [data.reference, context.userId, data.status, JSON.stringify(metadata)],
      );
    };

    if (data.status === "instructions_requested") {
      if (current.status === "instructions_requested") return toPurchase(current);
      if (current.status !== "created") {
        throw new Error("Cette commande ne peut pas recevoir d'instructions dans son état actuel.");
      }
      const rows = await sql.query<PurchaseRow>(
        `update purchase_orders
            set status = 'instructions_requested',
                payment_provider = 'mobile_money',
                updated_at = now()
          where reference = $1 and user_id = $2 and status = 'created'
          returning *`,
        [data.reference, context.userId],
      );
      if (!rows[0]) throw new Error("L'état de la commande a changé. Actualisez avant de continuer.");
      await event({ provider: "mobile_money" });
      return toPurchase(rows[0]);
    }

    if (data.status === "proof_ready") {
      if (current.status === "proof_ready") return toPurchase(current);
      if (current.status !== "instructions_requested") {
        throw new Error("Chargez d'abord les instructions de paiement officielles.");
      }
      const rows = await sql.query<PurchaseRow>(
        `update purchase_orders
            set status = 'proof_ready', updated_at = now()
          where reference = $1 and user_id = $2 and status = 'instructions_requested'
          returning *`,
        [data.reference, context.userId],
      );
      if (!rows[0]) throw new Error("L'état de la commande a changé. Actualisez avant de continuer.");
      await event({});
      return toPurchase(rows[0]);
    }

    // verification_pending
    if (current.status === "verification_pending") return toPurchase(current);
    if (current.status !== "proof_ready") {
      throw new Error("La commande doit être prête avant l'envoi de la preuve.");
    }
    if (!current.proof_attached || !current.proof_digest) {
      // Repli honnête : si l'upload privé a échoué (stockage indisponible),
      // l'empreinte fournie par le navigateur reste acceptée pour la
      // déduplication. La preuve n'est alors PAS consultable et l'admin voit
      // « aucun fichier stocké » ; le canal opérateur reste la source de vérité.
      if (!data.proofAttached || !data.proofDigest) {
        throw new Error("La preuve de paiement doit être uploadée avant la vérification.");
      }
    }
    const proofDigest = current.proof_digest ?? data.proofDigest!;
    if (!data.device) {
      throw new Error("L'identité de l'appareil est requise pour cette commande.");
    }
    const paymentReference = normalizePaymentReference(data.paymentReference ?? "");
    const rows = await sql.query<PurchaseRow>(
      `update purchase_orders
          set status = 'verification_pending',
              payment_reference = $3,
              payment_submitted_at = now(),
              proof_attached = true,
              proof_digest = $7,
              device_id = $4,
              device_key_id = $5,
              device_public_key = $6,
              updated_at = now()
        where reference = $1 and user_id = $2 and status = 'proof_ready'
        returning *`,
      [
        data.reference,
        context.userId,
        paymentReference,
        data.device.deviceId.toLowerCase(),
        data.device.deviceKeyId,
        data.device.publicKey,
        proofDigest,
      ],
    );
    if (!rows[0]) throw new Error("L'état de la commande a changé. Actualisez avant de continuer.");
    await event({
      paymentReference,
      proofDigest: proofDigest.slice(0, 16),
      deviceId: data.device.deviceId,
    });
    return toPurchase(rows[0]);
  });

export const listPremiumPurchaseOrdersForAdmin = createServerFn({ method: "POST" })
  .validator(z.object({ adminKey: z.string().max(200).optional() }).optional())
  .handler(async ({ data }) => {
    await assertPurchaseOperator(data?.adminKey);
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const rows = await sql.query<PurchaseRow>(
      `select * from purchase_orders
       order by updated_at desc
       limit 500`,
    );
    return rows.map(
      (row): AdminPurchaseOrder => ({
        purchase: toPurchase(row),
        userId: row.user_id,
        optimusId: row.optimus_id,
        paymentProvider: row.payment_provider,
        paymentReference: row.payment_reference,
        proofDigest: row.proof_digest,
        deviceId: row.device_id,
        paymentSubmittedAt: row.payment_submitted_at
          ? new Date(row.payment_submitted_at).getTime()
          : null,
        currency: row.currency ?? null,
        proofAvailable: Boolean(row.proof_object_path),
      }),
    );
  });

export const reviewPremiumPurchaseOrder = createServerFn({ method: "POST" })
  .validator(adminDecisionSchema)
  .handler(async ({ data }) => {
    const actorUserId = await assertPurchaseOperator(data.adminKey);
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const current = await purchaseByReference(sql, data.reference);
    if (!current) throw new Error("Commande introuvable.");
    const auditDecision = async (revokedLicenses: number) => {
      const { recordAdminAction } = await import("@/lib/admin/audit.server");
      await recordAdminAction(sql, {
        actor: actorUserId,
        action: `purchase.${data.decision}`,
        objectType: "purchase_order",
        objectId: data.reference,
        result: "success",
        metadata: {
          revokedLicenses,
          fromStatus: current.status,
          ...(data.note ? { note: data.note.slice(0, 500) } : {}),
        },
      });
    };

    if (current.status === data.decision) {
      let revokedLicenses = 0;
      if (data.decision === "refunded") {
        const count = await sql.query<{ count: number | string }>(
          `select count(*)::int as count
             from activation_keys
            where purchase_reference = $1 and revoked_at is not null`,
          [data.reference],
        );
        revokedLicenses = Number(count[0]?.count ?? 0);
      }
      await auditDecision(revokedLicenses);
      return { purchase: toPurchase(current), revokedLicenses, licenceExpiresAt: null };
    }

    if (data.decision === "payment_verified") {
      if (current.status !== "verification_pending") {
        throw new Error("La commande doit être en vérification avant validation du paiement.");
      }
      if (!current.payment_reference || !current.proof_digest || !current.proof_attached) {
        throw new Error("La référence et la preuve de paiement doivent être présentes.");
      }
    }
    if (data.decision === "delivered") {
      if (current.status !== "payment_verified") {
        throw new Error("Le paiement doit être validé avant livraison.");
      }
      if (!current.device_id || !current.device_key_id || !current.device_public_key) {
        throw new Error("Aucune demande appareil sécurisée n'est liée à cette commande.");
      }
    }
    if (data.decision === "refunded" && current.status !== "delivered") {
      throw new Error("Seule une commande livrée peut être marquée remboursée.");
    }
    if (data.decision === "rejected" && ["delivered", "refunded"].includes(current.status)) {
      throw new Error("Une commande déjà livrée ou remboursée ne peut pas être rejetée.");
    }

    if (data.decision === "refunded") {
      const refunded = await sql.query<PurchaseRow & { revoked_licenses: number | string }>(
        `with updated as (
           update purchase_orders
              set status = 'refunded',
                  refunded_at = coalesce(refunded_at, now()),
                  updated_at = now()
            where reference = $1 and status = 'delivered'
            returning *
         ), revoked as (
           update activation_keys
              set revoked_at = coalesce(revoked_at, now())
            where purchase_reference in (select reference from updated)
              and revoked_at is null
            returning id
         ), event as (
           insert into purchase_order_events (reference, actor_user_id, event_type, metadata)
           select reference,
                  $2,
                  'refunded',
                  jsonb_build_object(
                    'note', $3::text,
                    'revokedLicenses', (select count(*) from revoked)
                  )
             from updated
         )
         select updated.*, (select count(*) from revoked)::int as revoked_licenses
           from updated`,
        [data.reference, actorUserId, data.note ?? null],
      );
      const next = refunded[0];
      if (next) {
        const revokedLicenses = Number(next.revoked_licenses ?? 0);
        await auditDecision(revokedLicenses);
        return {
          purchase: toPurchase(next),
          revokedLicenses,
          licenceExpiresAt: null,
        };
      }

      const latest = await purchaseByReference(sql, data.reference);
      if (!latest) throw new Error("Commande introuvable.");
      if (latest.status === "refunded") {
        const count = await sql.query<{ count: number | string }>(
          `select count(*)::int as count
             from activation_keys
            where purchase_reference = $1 and revoked_at is not null`,
          [data.reference],
        );
        const revokedLicenses = Number(count[0]?.count ?? 0);
        await auditDecision(revokedLicenses);
        return {
          purchase: toPurchase(latest),
          revokedLicenses,
          licenceExpiresAt: null,
        };
      }
      throw new Error("L'état de la commande a changé. Actualisez avant de continuer.");
    }

    /**
     * LIVRAISON — le moment où la licence naît.
     *
     * L'abonnement est vendu pour `SUBSCRIPTION_MONTHS` mois : la commande
     * porte déjà l'appareil de l'acheteur (exigé avant `verification_pending`),
     * donc la licence est créée DANS LA MÊME instruction que le passage en
     * `delivered` — impossible d'avoir une commande livrée sans licence, ou une
     * licence sans commande livrée, même sous deux requêtes concurrentes (la
     * mise à jour n'aboutit que sur `status = 'payment_verified'`).
     *
     * `expires_at` vient de `licenseExpiryFor(offer, now, interval)` : 30 jours
     * pour l'abonnement MENSUEL (15 000 Ar), 90 jours pour le trimestriel. La
     * cadence n'étant pas persistée, elle est redéduite du montant et de la
     * devise de la commande (`billingIntervalForAmount`). Un achat à l'unité
     * reste à 90 jours. La ligne `activation_keys` est ce qui rend le
     * remboursement révocatoire : le chemin `refunded` cible `purchase_reference`.
     */
    if (data.decision === "delivered") {
      const licenceExpiresAt = licenseExpiryFor(
        current.offer,
        Date.now(),
        billingIntervalForAmount(current.amount, current.currency),
      );
      const delivered = await sql.query<
        PurchaseRow & { licence_expires_at: string | Date | null; licence_id: string | null }
      >(
        `with updated as (
           update purchase_orders
              set status = 'delivered',
                  delivered_at = coalesce(delivered_at, now()),
                  updated_at = now()
            where reference = $1 and status = $2
            returning *
         ), licence as (
           insert into activation_keys (
             key_hash, optimus_id, product, expires_at, purchase_reference, device_id, activated_at
           )
           select $3, optimus_id, product, $4::timestamptz, reference, device_id, now()
             from updated
            where device_id is not null
              and not exists (
                select 1 from activation_keys existing
                 where existing.purchase_reference = updated.reference
              )
           returning id, expires_at
         ), event as (
           insert into purchase_order_events (reference, actor_user_id, event_type, metadata)
           select reference,
                  $5,
                  'delivered',
                  jsonb_build_object(
                    'note', $6::text,
                    'offer', offer,
                    'licenceId', (select id from licence),
                    'licenceExpiresAt', (select expires_at from licence)
                  )
             from updated
         )
         select updated.*,
                (select id from licence) as licence_id,
                (select expires_at from licence) as licence_expires_at
           from updated`,
        [
          data.reference,
          "payment_verified",
          discardableKeyHash(),
          licenceExpiresAt,
          actorUserId,
          data.note ?? null,
        ],
      );
      const next = delivered[0];
      if (next) {
        // D1 : le pont `/api/licenses/session` ne lit QUE `public.licences`.
        // L'écriture est faite APRÈS la livraison actée (commande + activation_keys
        // dans la même requête) et sous garde : une panne de cette écriture est
        // journalisée avec sa cause et ne défait jamais le passage en `delivered`.
        await writePurchaseLicence(sql, next.reference, licenceExpiresAt);
        await auditDecision(0);
        return {
          purchase: toPurchase(next),
          revokedLicenses: 0,
          licenceExpiresAt: toIsoOrNull(next.licence_expires_at),
        };
      }

      const latest = await purchaseByReference(sql, data.reference);
      if (!latest) throw new Error("Commande introuvable.");
      if (latest.status === "delivered") {
        await auditDecision(0);
        return { purchase: toPurchase(latest), revokedLicenses: 0, licenceExpiresAt: null };
      }
      throw new Error("L'état de la commande a changé. Actualisez avant de continuer.");
    }

    const expectedStatus = current.status;
    const timestampColumn =
      data.decision === "payment_verified" ? "payment_verified_at" : "rejected_at";

    const updated = await sql.query<PurchaseRow>(
      `with updated as (
         update purchase_orders
            set status = $2,
                ${timestampColumn} = coalesce(${timestampColumn}, now()),
                updated_at = now()
          where reference = $1 and status = $4
          returning *
       ), event as (
         insert into purchase_order_events (reference, actor_user_id, event_type, metadata)
         select reference, $3, status, jsonb_build_object('note', $5::text)
           from updated
       )
       select * from updated`,
      [data.reference, data.decision, actorUserId, expectedStatus, data.note ?? null],
    );
    const next = updated[0];
    if (next) {
      await auditDecision(0);
      return { purchase: toPurchase(next), revokedLicenses: 0, licenceExpiresAt: null };
    }

    const latest = await purchaseByReference(sql, data.reference);
    if (!latest) throw new Error("Commande introuvable.");
    if (latest.status === data.decision) {
      await auditDecision(0);
      return { purchase: toPurchase(latest), revokedLicenses: 0, licenceExpiresAt: null };
    }
    throw new Error("L'état de la commande a changé. Actualisez avant de continuer.");
  });

/**
 * Ouvre la preuve privée d'une commande — ADMIN UNIQUEMENT.
 *
 * Le fichier vit dans un bucket Supabase privé (`payment-proofs`). Cette
 * fonction ne renvoie jamais le chemin brut : elle fabrique une URL signée de
 * 60 secondes, après vérification de la session admin, et journalise l'accès
 * dans `admin_actions`. Le bucket n'est jamais public.
 */
export const getPaymentProofUrl = createServerFn({ method: "POST" })
  .validator(z.object({ adminKey: z.string().min(1).max(200), reference: referenceSchema }))
  .handler(async ({ data }) => {
    const actor = await assertPurchaseOperator(data.adminKey);
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const row = await purchaseByReference(sql, data.reference);
    if (!row) throw new Error("Commande introuvable.");
    if (!row.proof_object_path) {
      throw new Error(
        "Aucune preuve n'est stockée pour cette commande (le demandeur n'a peut-être pas pu l'envoyer).",
      );
    }
    const { signedPaymentProofUrl } = await import("@/server/payment-proof-storage.server");
    const url = await signedPaymentProofUrl(row.proof_object_path, 60);
    if (!url) throw new Error("Le stockage des preuves est momentanément indisponible.");
    const { recordAdminAction } = await import("@/lib/admin/audit.server");
    await recordAdminAction(sql, {
      actor,
      action: "payment_proof.view",
      objectType: "purchase_order",
      objectId: data.reference,
      result: "success",
    });
    return { url, expiresIn: 60 };
  });

/**
 * Licence d'une commande livrée, POUR SON PROPRIÉTAIRE.
 *
 * Pourquoi ce chemin existe : jusqu'ici, livrer une commande ne produisait aucun
 * accès local — il fallait qu'un opérateur lance `scripts/issue-activation-key.mjs`
 * et transmette une clé à la main (modèle de vente mort, ABO-7). Ici l'acheteur
 * récupère lui-même le reçu signé de SA commande :
 *   · `reference` doit appartenir à `context.userId` (aucune énumération) ;
 *   · la commande doit être `delivered` (sinon `null`, rien à activer) ;
 *   · le reçu est lié à l'appareil enregistré sur la commande — le voler ne sert
 *     à rien, `verifyLicenseReceipt()` refuse un autre appareil ;
 *   · l'échéance est `activation_keys.expires_at` (90 jours pour l'abonnement,
 *     `null` pour un achat à l'unité), donc identique à ce que le serveur a écrit.
 *
 * Si la clé de signature n'est pas configurée, on renvoie la licence SANS reçu
 * (`status: "signing-unavailable"`) : la commande reste livrée, l'erreur est
 * journalisée côté serveur, jamais exposée. Le contenu d'un abonné peut aussi
 * s'ouvrir par la licence Supabase (`/api/licenses/session`).
 */
export const getPurchaseLicense = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ reference: referenceSchema }))
  .handler(async ({ data, context }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const current = await ownedPurchase(sql, data.reference, context.userId);
    if (!current) throw new Error("Commande introuvable.");
    if (current.status !== "delivered" || !current.device_id) return null;

    // Crée la licence si la commande a été livrée avant cette version (idempotent).
    const rows = await sql.query<{
      id: string;
      expires_at: string | Date | null;
      activated_at: string | Date;
    }>(
      `with existing as (
         select id, expires_at, activated_at
           from activation_keys
          where purchase_reference = $1
          order by created_at asc
          limit 1
       ), inserted as (
         insert into activation_keys (
           key_hash, optimus_id, product, expires_at, purchase_reference, device_id, activated_at
         )
         select $2, $3, $4, $5::timestamptz, $1, $6, now()
          where not exists (select 1 from existing)
         returning id, expires_at, activated_at
       )
       select * from existing
       union all
       select * from inserted`,
      [
        current.reference,
        discardableKeyHash(),
        current.optimus_id,
        current.product,
        licenseExpiryFor(
          current.offer,
          Date.now(),
          billingIntervalForAmount(current.amount, current.currency),
        ),
        current.device_id,
      ],
    );
    const licence = rows[0];
    if (!licence) throw new Error("Licence introuvable.");

    const issuedAt = toIsoOrNull(licence.activated_at) ?? new Date().toISOString();
    const expiresAt = toIsoOrNull(licence.expires_at);
    const base = {
      reference: current.reference,
      product: current.product,
      licenseId: licence.id,
      issuedAt,
      expiresAt,
    };

    // La clé est lue dans un module *.server.ts : deux garde-fous du dépôt
    // interdisent qu'une clé privée soit référencée dans un module isomorphe
    // (celui-ci est importé par des composants clients).
    const { readLicenseSigningKey } = await import("@/server/license-signing-key.server");
    const signingKey = readLicenseSigningKey();
    if (!signingKey) {
      console.warn("[purchase-license] clé de signature absente : reçu non signé");
      return { ...base, status: "signing-unavailable" as const, receipt: null };
    }

    try {
      const { signLicenseReceipt } = await import("@/content/license-receipt.server");
      const receipt: LicenseReceipt = signLicenseReceipt(
        {
          version: 1,
          licenseId: licence.id,
          product: current.product,
          optimusId: current.optimus_id,
          deviceId: current.device_id.toLowerCase(),
          issuedAt,
          expiresAt,
        },
        signingKey,
      );
      return { ...base, status: "issued" as const, receipt };
    } catch (error) {
      console.warn("[purchase-license] sign failed:", (error as Error).message);
      return { ...base, status: "signing-unavailable" as const, receipt: null };
    }
  });

// ─── Ariari (Mobile Money) — server fn avec authMiddleware ───

export const createAriariCheckout = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(createSchema)
  .handler(async ({ data, context }) => {
    const { createAriariPayment, isAriariConfigured } = await import(
      "@/server/ariari/ariari.server"
    );

    if (!isAriariConfigured()) {
      throw new Error("Paiement Mobile Money non configuré");
    }

    /**
     * La commande AVANT le paiement : Ariari ne sert qu'à encaisser une
     * commande déjà tracée. `clientRequestId` rend l'appel idempotent, donc un
     * retour de l'utilisateur sur ce point d'entrée retrouve la MÊME référence
     * (aucune commande en double).
     *
     * Conséquence assumée : un paiement abandonné laisse une commande en
     * `created`, visible dans « Mes achats » et close par le back-office.
     */
    const purchase = await createPurchaseOrderInternal(context.userId, data);

    const normalized = normalizePremiumOrderInput({
      offer: data.offer,
      specialty: data.specialty,
      deckNumber: data.deckNumber,
      interval: data.interval,
    });
    const order: PremiumOrder = {
      reference: "TEMP",
      offer: normalized.offer,
      specialty: normalized.specialty,
      deckNumber: normalized.deckNumber,
      interval: normalized.interval,
    };
    // Mobile Money : 15 000 Ar si mensuel, 35 000 Ar sinon (trimestriel).
    const amount = orderAmount(order);

    const origin =
      process.env.BETTER_AUTH_URL ??
      process.env.VITE_APP_URL ??
      "https://optimusmedical.pages.dev";

    const payment = await createAriariPayment({
      amount,
      name: `Optimus · ${purchase.reference}`,
      hooks: {
        redirectSuccess: `${origin}/paiement-retour?status=success&payment_id={PAYMENT_ID}`,
        redirectFailure: `${origin}/paiement-retour?status=failure&payment_id={PAYMENT_ID}`,
        silentSuccess: `${origin}/api/webhooks/ariari`,
        silentProgress: `${origin}/api/webhooks/ariari`,
        silentFailure: `${origin}/api/webhooks/ariari`,
      },
    });

    return {
      ok: true,
      paymentUrl: payment.url,
      paymentId: payment.id,
      amount,
      userId: context.userId,
      orderReference: purchase.reference,
    };
  });
