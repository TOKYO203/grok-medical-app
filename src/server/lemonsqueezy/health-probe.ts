/**
 * Sonde de disponibilité du tunnel de commande — LECTURE SEULE.
 *
 * POURQUOI CE MODULE EXISTE (défaut du 2026-12-13)
 * `GET /api/health/checkout` était appelée par des moniteurs à chaque minute et
 * ÉCRIVAIT une vraie commande : elle invoquait `createInternationalOrderRest`
 * avec un `user_id` factice (`00000000-…`) et un e-mail `diag@test.local`. Deux
 * conséquences mesurables :
 *   · `purchase_orders` se remplissait de commandes fantômes, faussant les
 *     compteurs commerciaux et rendant l'audit illisible ;
 *   · la sonde répondait `ready: false` quand l'écriture échouait (contrainte,
 *     doublon d'idempotence) alors que le checkout, lui, fonctionnait.
 *
 * RÈGLE : une sonde de disponibilité ne doit exercer QUE le droit de LECTURE
 * dont le tunnel a besoin (clé de service + schéma `purchase_orders`). Une
 * requête REST `GET … ?select=reference&limit=1` prouve exactement cela, sans
 * effet de bord. La décision est extraite ici pour être testable sans réseau.
 */

/** Délai au-delà duquel la lecture est considérée comme injoignable. */
export const HEALTH_READ_TIMEOUT_MS = 4_000;

export type CheckoutReadProbe = {
  ok: boolean;
  reason?: "read-failed" | "timeout";
};

/**
 * Lecture bornée de `purchase_orders` via l'API REST Supabase.
 *
 * Aucun `POST`, `PATCH` ou `DELETE` n'est possible ici : la méthode est figée à
 * `GET` et aucun corps n'est envoyé. `limit=1` borne le coût à une ligne.
 */
export async function readPurchaseOrdersProbe(input: {
  url: string;
  key: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<CheckoutReadProbe> {
  const base = (input.url ?? "").trim().replace(/\/+$/, "");
  const key = (input.key ?? "").trim();
  if (!base || !key) return { ok: false, reason: "read-failed" };

  const fetchImpl = input.fetchImpl ?? fetch;
  const endpoint = `${base}/rest/v1/purchase_orders?select=reference&limit=1`;
  const controller = new AbortController();
  const timer: ReturnType<typeof setTimeout> = setTimeout(
    () => controller.abort(),
    input.timeoutMs ?? HEALTH_READ_TIMEOUT_MS,
  );

  try {
    const response = await fetchImpl(endpoint, {
      // ⚠️ GET uniquement : la sonde ne doit JAMAIS créer de commande.
      method: "GET",
      headers: {
        apikey: key,
        authorization: `Bearer ${key}`,
        accept: "application/json",
        // Pas de `count=exact` : inutile et plus coûteux côté Postgres.
        prefer: "count=none",
      },
      signal: controller.signal,
    });
    if (!response.ok) return { ok: false, reason: "read-failed" };

    const rows: unknown = await response.json().catch(() => null);
    if (!Array.isArray(rows)) return { ok: false, reason: "read-failed" };
    return { ok: true };
  } catch {
    // Aucun message d'erreur n'est propagé : la route ne divulgue que des
    // booléens (le détail reste dans les journaux serveur).
    return { ok: false, reason: controller.signal.aborted ? "timeout" : "read-failed" };
  } finally {
    clearTimeout(timer);
  }
}

export type CheckoutReadiness = {
  /** Le déploiement peut-il encaisser un paiement maintenant ? */
  ready: boolean;
  /**
   * Nom historique conservé pour les moniteurs existants : il ne teste plus une
   * RPC d'écriture, mais la seule lecture de `purchase_orders`.
   */
  rpcTest: { ok: boolean };
};

/**
 * Décide de l'état « prêt à encaisser » à partir de la configuration et de la
 * sonde de lecture. Fonction PURE : aucune horloge, aucun réseau.
 */
export function decideCheckoutReadiness(input: {
  hasIdentityConfig: boolean;
  hasServiceKey: boolean;
  read: CheckoutReadProbe;
}): CheckoutReadiness {
  return {
    // Une configuration incomplète interdit d'encaisser, même si la base répond.
    ready: input.hasIdentityConfig && input.hasServiceKey && input.read.ok === true,
    rpcTest: { ok: input.read.ok === true },
  };
}
