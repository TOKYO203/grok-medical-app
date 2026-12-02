import { createClient } from "@supabase/supabase-js";
import {
  orderLabel,
  orderProduct,
  PURCHASE_REFERENCE_PATTERN,
  type PremiumOrder,
} from "../../content/purchase-order.ts";
import { subscriptionAmountCents, type BillingInterval } from "../../content/international.ts";
import { makeInternationalReference, type CheckoutIdentity } from "./checkout.server.ts";
import {
  mergedServerEnv,
  resolveSupabaseServiceKey,
  resolveSupabaseUrl,
} from "../supabase-env.server.ts";

const SUBSCRIPTION_ORDER: PremiumOrder = {
  reference: "CMD-SUB-PREVIEW-00000000",
  offer: "subscription",
  specialty: "all",
  deckNumber: 1,
};

const ORDER_CURRENCY = "EUR";

type Result =
  | { ok: true; reference: string; userId: string; created: boolean; expiresAt: string | null }
  | { ok: false; reason: "database"; debug?: string };

/**
 * Commande internationale via la RPC Supabase (variante V2).
 *
 * Identique à la variante d'origine, à une différence près : la configuration
 * serveur est lue via `supabase-env.server.ts`, seule source de vérité pour
 * l'URL et la clé de service. Ce module ne nomme donc jamais la variable
 * d'environnement sensible.
 *
 * `interval` (défaut trimestre) choisit le montant réellement débité :
 * 699 = 6,99 € le mois, 1899 = 18,99 € le trimestre. Le libellé suit la même
 * cadence, donc la ligne en base ne peut pas annoncer un mois pour un montant
 * trimestriel.
 */
export async function createInternationalOrderRestV2(input: {
  identity: CheckoutIdentity;
  clientRequestId: string;
  interval?: BillingInterval;
  now?: number;
}): Promise<Result> {
  const env = mergedServerEnv();
  const url = resolveSupabaseUrl(env);
  const key = resolveSupabaseServiceKey(env);
  if (!url || !key) {
    console.error("[checkout-rest-v2] URL ou clé de service absente");
    return {
      ok: false,
      reason: "database",
      debug: "env:url=" + Boolean(url) + " key=" + Boolean(key),
    };
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const now = input.now ?? Date.now();
  const interval: BillingInterval = input.interval === "month" ? "month" : "quarter";
  const reference = makeInternationalReference(now);
  const order: PremiumOrder = { ...SUBSCRIPTION_ORDER, interval };
  const product = orderProduct(order);
  const label = `${orderLabel(order)} · Paiement international`;
  const amount = subscriptionAmountCents(interval);
  if (!PURCHASE_REFERENCE_PATTERN.test(reference)) throw new Error("Référence invalide");

  const { data, error } = await supabase.rpc("create_international_order", {
    p_reference: reference,
    p_user_id: input.identity.userId,
    p_client_request_id: input.clientRequestId,
    p_product: product,
    p_label: label,
    p_amount: amount,
    p_currency: ORDER_CURRENCY,
    p_email: input.identity.email,
  });

  if (error) {
    console.error("[checkout-rest-v2] RPC échouée :", error.message);
    return { ok: false, reason: "database", debug: "rpc:" + error.message };
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row.out_reference !== "string" || typeof row.out_user_id !== "string") {
    console.error("[checkout-rest-v2] Réponse inattendue :", data);
    return {
      ok: false,
      reason: "database",
      debug: "shape:" + JSON.stringify(data).substring(0, 200),
    };
  }

  return {
    ok: true,
    reference: row.out_reference,
    userId: row.out_user_id,
    created: row.was_created === true,
    expiresAt: null,
  };
}
