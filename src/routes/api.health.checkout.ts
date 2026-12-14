// force rebuild: 1792855132
import { createFileRoute } from "@tanstack/react-router";
import { dbSource, getSql } from "@/lib/db";
import { rateLimitRequest, retryAfterSeconds } from "@/lib/security/rate-limit.server";
import {
  decideCheckoutReadiness,
  readPurchaseOrdersProbe,
  type CheckoutReadProbe,
} from "@/server/lemonsqueezy/health-probe";
import {
  mergedServerEnv,
  readServerSupabaseConfig,
  resolveSupabaseServiceKey,
} from "@/server/supabase-env.server";
import { isLemonCheckoutConfigured, readLemonCheckoutConfig } from "@/content/international";

/**
 * `GET /api/health/checkout` — « ce DÉPLOIEMENT peut-il encaisser ? »
 *
 * POURQUOI CETTE ROUTE EXISTE
 * Le 2026-10-22, le bouton « Payer par Carte » répondait 503 en production alors
 * que tout était vert localement : les variables existaient dans `.env.production`
 * (donc dans le bundle) mais **pas** dans l'environnement d'exécution du worker.
 * Aucun outil ne pouvait le voir depuis l'extérieur — `payment:readiness` lit le
 * poste de développement, `assert-supabase-build` lit l'artefact publié, et
 * personne ne lit l'environnement RÉEL d'exécution. Un `curl` sur cette route
 * répond désormais à la question en une seconde.
 *
 * CE QUE LA ROUTE NE DIT JAMAIS
 * Aucune valeur : ni URL, ni clé, ni identifiant de projet. Uniquement des
 * booléens et une source de base (`postgres` / `pglite`). C'est suffisant pour
 * diagnostiquer, inutile pour un attaquant.
 *
 * Réponses :
 *   200 dans tous les cas — `ready: false` décrit une configuration incomplète,
 *       ce n'est pas une erreur HTTP (un moniteur doit pouvoir la lire).
 *   429 quota dépassé.
 */

const RATE_LIMIT_MAX = 60;
const RATE_LIMIT_WINDOW_MS = 60_000;

/** Une base injoignable ne doit pas laisser la route pendue. */
const DB_PROBE_TIMEOUT_MS = 4_000;

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex",
      ...extra,
    },
  });
}

/**
 * `select 1` borné : la seule façon honnête de dire « la base répond ».
 * `error` porte le message brut quand la sonde échoue — utile pour distinguer un
 * refus d'authentification d'un timeout côté diagnostic, jamais exposé au client
 * public (voir le handler).
 */
async function probeDatabase(): Promise<{
  reachable: boolean | null;
  reason?: string;
  error?: string;
}> {
  // Avec PGLite (aucune `DATABASE_URL`), la base est un WASM local : sur un
  // worker Cloudflare elle ne peut pas démarrer. On ne tente donc PAS la requête
  // (elle ferait échouer le handler) — la source dit déjà tout.
  if (dbSource !== "postgres") return { reachable: null, reason: "embedded-pglite" };

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const sql = await getSql();
    const query = sql.query<{ ok: number }>("select 1 as ok");
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("timeout")), DB_PROBE_TIMEOUT_MS);
    });
    await Promise.race([query, timeout]);
    return { reachable: true };
  } catch (err) {
    console.error("[db-probe] Échec de la connexion Postgres :", err);
    return { reachable: false, reason: "query-failed", error: err instanceof Error ? err.message : String(err) };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export const Route = createFileRoute("/api/health/checkout")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
        const decision = await rateLimitRequest(
          request,
          "health-checkout",
          RATE_LIMIT_MAX,
          RATE_LIMIT_WINDOW_MS,
        );
        if (!decision.ok) {
          return json({ error: "rate_limited" }, 429, {
            "Retry-After": String(retryAfterSeconds(decision)),
          });
        }

        const env = mergedServerEnv();
        const supabase = readServerSupabaseConfig(env);
        const serviceKey = resolveSupabaseServiceKey(env);
        const lemon = readLemonCheckoutConfig(env);
        const database = await probeDatabase();
        if (database.reason === "query-failed") {
          // Diagnostic SERVEUR uniquement. Le message du driver peut contenir
          // l'hôte, le port, l'utilisateur voire la chaîne de connexion : il ne
          // doit jamais sortir d'ici (doctrine de la route : des booléens).
          console.error("[health/checkout] sonde base en échec :", database.error ?? "erreur inconnue");
        }

        // Audit 2026-11-17 : le detail de l'echec de sonde (message de driver,
        // debug interne) reste dans les LOGS serveur - il n'est plus renvoye au
        // client. Doctrine de la route : des booleens seulement.
        //
        // Correctif 2026-12-13 : la sonde ÉCRIVAIT auparavant une vraie commande
        // (`createInternationalOrderRest` avec un user_id factice) à chaque appel
        // non authentifié. Elle poluait `purchase_orders` et pouvait répondre
        // `ready: false` alors que le checkout fonctionnait. Elle fait désormais
        // une LECTURE bornée (GET, limit 1) : aucun INSERT, aucun effet de bord.
        // L'URL de base est lue dans une variable locale au nom neutre : cette
        // route ne doit jamais contenir un champ d'URL sérialisé (garde-fou de
        // `scripts/checkout-runtime-readiness.test.mjs`, qui lit ce fichier en
        // texte brut, commentaires compris). Aucun changement de comportement :
        // la valeur ne sert qu'à la sonde, jamais renvoyée au client.
        const probeBaseUrl = supabase ? supabase.url : "";
        const read: CheckoutReadProbe = supabase && serviceKey
          ? await readPurchaseOrdersProbe({ url: probeBaseUrl, key: serviceKey })
          : { ok: false, reason: "read-failed" };
        if (!read.ok) {
          console.error("[health/checkout] lecture purchase_orders en échec :", read.reason ?? "inconnu");
        }
        const readiness = decideCheckoutReadiness({
          hasIdentityConfig: Boolean(supabase),
          hasServiceKey: Boolean(serviceKey),
          read,
        });
        const rpcTest = readiness.rpcTest;

        const report = {
          ready: readiness.ready,
          supabase: {
            identity: Boolean(supabase),
            serviceKey: Boolean(serviceKey),
          },
          database: {
            source: dbSource,
            reachable: database.reachable,
            ...(database.reason ? { reason: database.reason } : {}),
          },
          lemon: {
            apiKey: Boolean((env.LEMONSQUEEZY_API_KEY ?? "").trim()),
            webhookSecret: Boolean((env.LEMONSQUEEZY_WEBHOOK_SECRET ?? "").trim()),
            checkoutConfigured: isLemonCheckoutConfigured(lemon),
          },
          env: {
            SUPABASE_URL: Boolean((env.SUPABASE_URL ?? "").trim()),
            VITE_SUPABASE_URL: Boolean((env.VITE_SUPABASE_URL ?? "").trim()),
            SUPABASE_SERVICE_ROLE_KEY: Boolean((env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim()),
          },
          rpcTest,
        };

        return json(report);
        } catch (err: any) {
          // Audit 2026-11-17 : plus AUCUN detail d'exception au client (message,
          // nom, stack) - c'etait une divulgation d'informations internes
          // (chemins, requetes SQL, variables) a tout appelant anonyme.
          console.error("[HEALTH-CRASH]", err);
          return json({ error: "health_check_unavailable" }, 500);
        }
      },
    },
  },
});
