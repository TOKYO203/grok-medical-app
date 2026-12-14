import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { GROK_PROVIDERS } from "./providers";
import { evaluateSupabasePublicReadiness } from "./runtime-readiness";

export type AuthRuntimeStatus = {
  enabled: boolean;
  ready: boolean;
  mode:
    | "disabled"
    | "configured"
    | "sandbox-preview"
    | "missing-public-origin"
    | "missing-public-key"
    | "missing-deployment-config";
  providers: readonly { providerId: string; label: string }[];
  message: string | null;
  /**
   * Vrai quand le SERVEUR a la paire Supabase publique (adresse du projet +
   * clé anonyme). Ce n'est PAS une promesse que le navigateur peut se connecter :
   * le client lit ses constantes `VITE_SUPABASE_*` figées au build, et la sonde
   * ne transmet pas la paire. /login monte donc AuthScreen sur
   * `isSupabaseConfigured` (build) et n'utilise ce champ que pour afficher le
   * message « compilée sans configuration cloud » quand le serveur en a une mais
   * pas le bundle (revue QA, P1).
   */
  supabaseConfigured: boolean;
};

const env = (key: string): string | undefined => {
  const value = process.env[key]?.trim();
  return value ? value : undefined;
};

function requestHostname(): string | null {
  const request = getRequest();
  if (!request) return null;
  try {
    return new URL(request.url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Public, non-sensitive readiness probe used by the login screen.
 * It never returns client ids, secrets, database details or provider credentials.
 */
export const getAuthRuntimeStatus = createServerFn({ method: "GET" }).handler(
  async (): Promise<AuthRuntimeStatus> => {
    const enabled = env("VITE_AUTH_ENABLED") !== "false";
    if (!enabled) {
      return {
        enabled: false,
        ready: false,
        mode: "disabled",
        providers: [],
        message: "La connexion cloud est désactivée sur cet environnement.",
        supabaseConfigured: false,
      };
    }

    // Supabase est la source d'authentification de production (email/mot de
    // passe, écran `AuthScreen` de /login) : dès que sa configuration PUBLIQUE
    // est présente, la connexion est PRÊTE — avec ou sans broker Better Auth
    // (Google/X). Avant ce correctif, la sonde ne regardait QUE le broker :
    // un déploiement Supabase parfaitement configuré affichait « Cette version
    // a été compilée sans configuration cloud » sur /profil, alors que la
    // connexion fonctionnait. (Audit 2026-11-10, Worker optimus-medical-prod.)
    //
    // D3 : `ready` ne peut plus être vrai sur la seule présence d'une clé
    // réservée au serveur. Le navigateur ne la reçoit jamais ; déclarer « prêt »
    // sur cette base montrait un formulaire de connexion condamné à échouer.
    // Ce fichier ne lit donc plus AUCUNE clé privilégiée : seule la paire
    // PUBLIQUE (adresse du projet + clé anonyme) est résolue ici.
    const supabaseUrl = env("SUPABASE_URL") ?? env("VITE_SUPABASE_URL");
    const supabaseKey = env("SUPABASE_ANON_KEY") ?? env("VITE_SUPABASE_ANON_KEY");
    // Entrée à champs neutres : la sonde ne reçoit que des valeurs déjà
    // résolues, jamais un nom de variable d'environnement suivi d'une valeur.
    // Le champ privilégié du contrat de la sonde reste volontairement omis :
    // aucune clé serveur n'est lue ni transmise depuis ce module.
    const supabaseReadiness = evaluateSupabasePublicReadiness({
      url: supabaseUrl,
      anonKey: supabaseKey,
    });

    if (supabaseReadiness.ready && supabaseUrl && supabaseKey) {
      return {
        enabled: true,
        ready: true,
        mode: "configured",
        providers: [],
        message: null,
        supabaseConfigured: true,
      };
    }

    const hostname = requestHostname();
    if (hostname?.endsWith(".grok-sandbox.com")) {
      return {
        enabled: true,
        ready: true,
        mode: "sandbox-preview",
        providers: GROK_PROVIDERS.map(({ providerId, label }) => ({ providerId, label })),
        message: null,
        supabaseConfigured: false,
      };
    }

    const hasInjectedBrokerClient = Boolean(
      env("GROK_AUTH_CLIENT_ID") && env("GROK_AUTH_CLIENT_SECRET"),
    );
    const hasPublicOrigin = Boolean(
      env("BETTER_AUTH_URL") ||
        env("VERCEL_BRANCH_URL") ||
        env("VERCEL_URL") ||
        env("VERCEL_PROJECT_PRODUCTION_URL") ||
        env("CF_PAGES_URL"),
    );

    if (hasInjectedBrokerClient && hasPublicOrigin) {
      return {
        enabled: true,
        ready: true,
        mode: "configured",
        providers: GROK_PROVIDERS.map(({ providerId, label }) => ({ providerId, label })),
        message: null,
        supabaseConfigured: false,
      };
    }

    if (hasInjectedBrokerClient && !hasPublicOrigin) {
      return {
        enabled: true,
        ready: false,
        mode: "missing-public-origin",
        providers: [],
        message:
          "Le compte cloud est presque prêt, mais l'URL publique de connexion n'est pas configurée sur ce déploiement.",
        supabaseConfigured: false,
      };
    }

    // ORDRE VOLONTAIRE — une configuration RÉELLEMENT UTILISABLE prime sur un
    // diagnostic de configuration PARTIELLE.
    //
    // Ce test est placé après la branche Supabase `configured`, après le bac à
    // sable `.grok-sandbox.com` et après les deux branches du broker Better Auth
    // (`configured` puis `missing-public-origin`). Placé plus haut, il capturait
    // tout déploiement ayant une URL Supabase sans clé anonyme — y compris un
    // déploiement broker légitime, à qui il servait alors un diagnostic FAUX et
    // DÉFINITIF (« ajoutez la clé publique anonyme ») tout en supprimant le
    // formulaire broker pourtant fonctionnel. C'était la même classe de bug que
    // le faux « prêt » d'origine, inversée en faux « impossible » : la connexion
    // réellement disponible doit donc être évaluée AVANT ce message.
    //
    // Configuration Supabase sans clé PUBLIQUE utilisable par le navigateur :
    // la cause est définitive pour ce déploiement et doit être nommée, sinon
    // l'utilisateur voit un formulaire qui échouera toujours. Le message décrit
    // les deux causes (clé publique absente, ou seule une clé réservée au
    // serveur présente) sans citer le nom d'une variable privilégiée.
    if (!supabaseReadiness.ready && supabaseReadiness.reason === "missing-public-key") {
      return {
        enabled: true,
        ready: false,
        mode: "missing-public-key",
        providers: [],
        message:
          "La clé publique nécessaire au navigateur n'est pas configurée sur ce déploiement ; une clé réservée au serveur ne peut pas servir à la connexion. Ajoutez la clé publique anonyme (SUPABASE_ANON_KEY ou VITE_SUPABASE_ANON_KEY).",
        supabaseConfigured: false,
      };
    }

    return {
      enabled: true,
      ready: false,
      mode: "missing-deployment-config",
      providers: [],
      /**
       * FORMULATION CORRIGÉE (audit du 2026-10-22).
       *
       * L'ancien texte — « la connexion cloud n'est pas encore configurée sur ce
       * déploiement » — laissait croire à un service temporairement indisponible,
       * alors que la cause est DÉFINITIVE pour cet artefact : il a été compilé
       * sans les variables `VITE_SUPABASE_*`, donc le bundle ne contient aucune
       * adresse de cloud. Aucune reconnexion ne peut réussir, et le dire
       * autrement fait tourner l'utilisateur en rond.
       *
       * Le contrôle `scripts/assert-supabase-build.mjs` empêche désormais qu'un
       * tel build soit publié ; ce message ne doit plus jamais apparaître en
       * production, seulement sur un artefact local volontairement sans cloud.
       */
      message:
        "Cette version a été compilée sans configuration cloud : la connexion est impossible ici, et réessayer ne changera rien. Optimus reste entièrement utilisable localement ; vos données vous suivront dès la première connexion d'une version configurée.",
      supabaseConfigured: false,
    };
  },
);
