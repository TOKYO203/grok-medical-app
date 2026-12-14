/**
 * Handler HTTP du webhook Lemon Squeezy — la seule partie « Request/Response ».
 *
 * Il est isolé de la route (`src/routes/api.webhooks.lemonsqueezy.ts`) pour une
 * raison précise : on peut alors l'appeler DIRECTEMENT dans un test avec un
 * `Request` fabriqué, et vérifier les codes HTTP réellement renvoyés (401 sur
 * signature invalide, 200 sur rejeu, 503 sur panne) — pas seulement la valeur
 * d'un booléen interne.
 *
 * SÉMANTIQUE DES CODES (elle pilote les rejeux de Lemon Squeezy) :
 *   401 / 400 / 413 → appel non authentifié ou illisible : inutile de rejouer.
 *   200             → traité, ignoré (non payé), déjà traité, ou non rattachable
 *                     pour une cause DÉFINITIVE (`missing-user`, …) : rejouer
 *                     est sans effet, donc on l'arrête.
 *   503             → panne TRANSITOIRE de notre côté (base, Supabase, secret
 *                     absent) OU événement non rattaché pour une cause
 *                     CORRIGEABLE (`order-not-found`, `amount-mismatch`) : on
 *                     répond 5xx pour que l'événement soit rejoué après
 *                     correction. Répondre 200 perdrait un paiement en silence.
 */

import {
  MAX_WEBHOOK_BYTES,
  SIGNATURE_HEADER,
  extractLemonEvent,
  isRefundEvent,
  lemonWebhookSecret,
  verifyLemonSignature,
  type LemonEvent,
} from "./signature.ts";
import {
  deliverLemonEvent,
  revokeLemonEvent,
  type DeliveryOutcome,
  type WebhookSql,
} from "./delivery.ts";
import { deliverLemonEventRest } from "./delivery-rest.ts";

type Env = Record<string, string | undefined>;

export type WebhookDeps = {
  /** Base de données ; chargée à la demande en production. */
  sql?: WebhookSql;
  fetchImpl?: typeof fetch;
  env?: Env;
  now?: () => number;
  /** Force le secret (tests). `undefined` ⇒ lu depuis l'environnement. */
  secret?: string | null;
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      // Une réponse de webhook n'est jamais mise en cache par un proxy.
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

/** Réponse HTTP associée à une issue métier. */
export function responseForOutcome(outcome: DeliveryOutcome): Response {
  switch (outcome.kind) {
    case "delivered":
      return json({
        ok: true,
        outcome: "delivered",
        reference: outcome.reference,
        licenceId: outcome.licenceId,
        expiresAt: outcome.expiresAt,
      });
    case "duplicate":
      return json({ ok: true, outcome: "duplicate", eventKey: outcome.eventKey });
    case "revoked":
      return json({
        ok: true,
        outcome: "revoked",
        reference: outcome.reference,
        orderId: outcome.orderId,
        revokedLicences: outcome.revokedLicences,
        orderRefunded: outcome.orderRefunded,
      });
    case "ignored":
      return json({ ok: true, outcome: "ignored", reason: outcome.reason });
    case "unmatched": {
      // DEUX familles d'« unmatched », qui n'appellent PAS la même réponse.
      //
      //  · order-not-found / amount-mismatch : la cause est CORRIGEABLE côté
      //    données (commande créée après le clic, montant ou devise réaligné).
      //    Répondre 200 faisait croire à Lemon Squeezy que tout était traité :
      //    il ne rejouait jamais, et le paiement encaissé restait sans licence.
      //    On répond donc 503 pour obtenir le rejeu après correction.
      //  · missing-user (et les autres) : aucun rejeu ne créera l'identité
      //    manquante. L'événement reste en base
      //    (`webhook_events.status = 'unmatched'`) pour un traitement manuel —
      //    rien n'est perdu, et on répond 200 pour arrêter les tentatives.
      if (outcome.reason === "order-not-found" || outcome.reason === "amount-mismatch") {
        return json({ ok: false, outcome: "unmatched", reason: outcome.reason }, 503);
      }
      return json({ ok: true, outcome: "unmatched", reason: outcome.reason });
    }
    case "failed":
      return json({ ok: false, outcome: "failed", reason: outcome.reason }, 503);
  }
}

/**
 * Traite une requête de webhook de bout en bout.
 *
 * `pollEvent` sert aux tests : il permet de rejouer le même événement comme le
 * ferait Lemon Squeezy.
 */
export async function handleLemonWebhook(
  request: Request,
  deps: WebhookDeps = {},
): Promise<Response> {
  const env = deps.env ?? (process.env as Env);

  // 1. Corps BRUT, borné. On n'appelle JAMAIS `request.json()` : la signature
  //    porte sur les octets reçus, pas sur un objet réécrit.
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_WEBHOOK_BYTES) {
    return json({ ok: false, error: "payload_too_large" }, 413);
  }
  const rawBody = await request.text().catch(() => "");
  if (rawBody.length > MAX_WEBHOOK_BYTES) {
    return json({ ok: false, error: "payload_too_large" }, 413);
  }

  // 2. Signature — AVANT tout parsing, tout accès base et toute écriture.
  const secret = deps.secret === undefined ? lemonWebhookSecret(env) : deps.secret;
  const verdict = await verifyLemonSignature(
    rawBody,
    request.headers.get(SIGNATURE_HEADER),
    secret,
  );
  if (verdict === "unconfigured") {
    console.error("[lemonsqueezy] LEMONSQUEEZY_WEBHOOK_SECRET absent : webhook refusé");
    return json({ ok: false, error: "webhook_unconfigured" }, 503);
  }
  if (verdict === "invalid") {
    // Aucun détail sur la raison : même réponse pour un en-tête absent, mal
    // formé ou simplement faux (pas d'oracle pour un attaquant).
    return json({ ok: false, error: "invalid_signature" }, 401);
  }

  // 3. Parsing et lecture seulement APRÈS authentification.
  let event: LemonEvent | null;
  try {
    event = extractLemonEvent(JSON.parse(rawBody));
  } catch {
    return json({ ok: false, error: "invalid_body" }, 400);
  }
  if (!event) return json({ ok: false, error: "invalid_body" }, 400);

  // 4. Effets métier.
  //
  // Un remboursement ne passe JAMAIS par le chemin payé : `event.paid` vaut
  // `false` (ou l'événement est `order_refunded`), et la révocation doit avoir
  // lieu même sans identité dans le payload. Elle écrit la révocation de la
  // licence et, pour une commande livrée, l'état `refunded`.
  if (isRefundEvent(event)) {
    let refundOutcome: DeliveryOutcome;
    try {
      const sql = deps.sql ?? (await (await import("@/lib/db")).getSql());
      refundOutcome = await revokeLemonEvent(event, {
        sql,
        fetchImpl: deps.fetchImpl,
        env,
        now: deps.now,
      });
    } catch (error) {
      console.error("[lemonsqueezy] remboursement impossible :", error);
      refundOutcome = { kind: "failed", reason: "database" };
    }
    if (refundOutcome.kind === "revoked") {
      console.info(
        `[lemonsqueezy] remboursement ${event.orderId} → ${refundOutcome.reference} révoquée (${refundOutcome.revokedLicences} licence(s))`,
      );
    } else if (refundOutcome.kind === "unmatched") {
      console.warn(
        `[lemonsqueezy] remboursement ${event.orderId} non rattaché (${refundOutcome.reason})`,
      );
    } else if (refundOutcome.kind === "failed") {
      console.error(
        `[lemonsqueezy] remboursement ${event.orderId} échoué (${refundOutcome.reason})`,
      );
    }
    return responseForOutcome(refundOutcome);
  }

  let outcome: DeliveryOutcome;
  if (deps.sql) {
    outcome = await deliverLemonEvent(event, { sql: deps.sql, fetchImpl: deps.fetchImpl, env, now: deps.now });
  } else {
    outcome = await deliverLemonEventRest(event, { env, now: deps.now });
  }
  if (outcome.kind === "delivered") {
    console.info(
      `[lemonsqueezy] ${event.name} ${event.orderId} → ${outcome.reference} livrée`,
    );
  } else if (outcome.kind === "unmatched") {
    console.warn(
      `[lemonsqueezy] ${event.name} ${event.orderId} non rattaché (${outcome.reason})`,
    );
  } else if (outcome.kind === "failed") {
    console.error(`[lemonsqueezy] ${event.name} ${event.orderId} échoué (${outcome.reason})`);
  }

  return responseForOutcome(outcome);
}
