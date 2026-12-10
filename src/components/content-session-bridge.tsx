import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "@tanstack/react-router";
import { useAuth } from "@/hooks/useAuth";
import { getTokenRaw, hasContentSession } from "@/lib/auth/session";
import { subscribeAppRefresh } from "@/lib/app-events";
import {
  CONTENT_ENTITLEMENT_ID,
  planContentEntitlement,
} from "@/lib/cloud/content-entitlement";
import {
  ensureContentSession,
  getContentServerSnapshot,
  getContentSessionSnapshot,
  subscribeContentSession,
} from "@/lib/cloud/content-session";
import {
  getCloudAuthServerSnapshot,
  getCloudAuthSnapshot,
  subscribeCloudAuth,
} from "@/lib/cloud/session";
import { useOptimus } from "@/state/store";

/**
 * PONT DE SESSION DE CONTENU — monté au démarrage de l'application.
 *
 * Il établit, sans aucune action de l'utilisateur, la session de contenu à
 * partir de la licence Supabase (voir `@/lib/cloud/content-session`) :
 *   • jeton de 24 h déjà valide → rien à faire ;
 *   • licence Supabase active  → jeton obtenu automatiquement.
 *
 * POURQUOI ICI ET PAS DANS `/pro`
 * Le jeton est nécessaire dès la PREMIÈRE page de contenu (lien direct,
 * favori, retour d'un appareil). Le pont vit donc dans le shell applicatif,
 * hors de toute route : `/signes` et `/pathologie/$slug` n'ont plus à savoir
 * d'où vient l'accès.
 *
 * ⚠️ DROIT LOCAL DÉRIVÉ DU JETON (QA L5-2)
 * Quand le jeton est obtenu, on propage un droit `OPTIMUS_PRO` local **daté de
 * l'échéance réelle du jeton** (`planContentEntitlement`, module pur testé) :
 *   · jamais `expiresAt: null` (plus de Premium local permanent) ;
 *   · jamais posé pour un jeton d'essai (`licenseId: "trial"`) ;
 *   · retiré dès que la session de contenu est réinitialisée (`resetContentSession`),
 *     remplacée par un jeton expiré, ou change de génération ; un minuteur le
 *     retire aussi à l'heure exacte de l'expiration.
 * Le serveur reste seul juge de l'accès au contenu ; ce droit ne pilote que
 * l'interface (onglets, badges, bandeaux).
 *
 * ⚠️ POURQUOI ON S'ABONNE À LA SESSION CLOUD
 * `ensureContentSession()` attend la session cloud, mais avec une borne courte
 * (2,5 s) : sur un démarrage à froid très lent (chunk du SDK, réseau mobile),
 * elle peut encore être « loading » à cet instant. Sans abonnement, le pont
 * aurait conclu « pas de session » et n'aurait JAMAIS réessayé de la visite —
 * l'utilisateur restait verrouillé jusqu'au rechargement suivant. L'effet se
 * rejoue donc à chaque transition de l'état cloud, et `ensureContentSession`
 * reste dédupliqué (une seule requête en vol quel que soit le nombre d'appels).
 */

/**
 * Aligne le droit local sur le jeton RÉELLEMENT présent.
 *
 * Idempotent : sans changement, le store n'est pas réécrit (pas de rendu inutile).
 */
function reconcileContentEntitlement(now = Date.now()): void {
  const plan = planContentEntitlement({ token: getTokenRaw(), now });

  useOptimus.setState((state) => {
    const existing = state.entitlements.find(
      (entitlement) => entitlement.id === CONTENT_ENTITLEMENT_ID,
    );
    const others = state.entitlements.filter(
      (entitlement) => entitlement.id !== CONTENT_ENTITLEMENT_ID,
    );

    let entitlements = others;
    if (plan.action === "grant") {
      if (
        existing &&
        existing.product === "OPTIMUS_PRO" &&
        existing.expiresAt === plan.expiresAt
      ) {
        return {};
      }
      entitlements = [
        ...others,
        {
          id: CONTENT_ENTITLEMENT_ID,
          product: "OPTIMUS_PRO",
          issuedAt: now,
          expiresAt: plan.expiresAt,
        },
      ];
    } else if (!existing) {
      // Rien à retirer : le tier a déjà été recalculé lors du retrait précédent.
      return {};
    }

    const hasPro = entitlements.some(
      (entitlement) =>
        entitlement.product === "OPTIMUS_PRO" &&
        (entitlement.expiresAt === null || entitlement.expiresAt > now),
    );
    const tier =
      state.profile.admin === true || hasPro
        ? "pro"
        : state.profile.optimusId === "OM-GUEST"
          ? "guest"
          : "free";

    if (tier === state.profile.tier) return { entitlements };
    return { entitlements, profile: { ...state.profile, tier } };
  });
}

export function ContentSessionBridge() {
  const { status, session } = useAuth();
  const hydrated = useOptimus((state) => state.hydrated);
  const router = useRouter();
  const userId = session?.user?.id ?? null;

  // S'abonner DÉMARRE le SDK Supabase : c'est aussi ce qui fait sortir l'état
  // de « loading » quand aucun autre composant ne l'écoute.
  const cloudAuth = useSyncExternalStore(
    subscribeCloudAuth,
    getCloudAuthSnapshot,
    getCloudAuthServerSnapshot,
  );
  const cloudUserId = cloudAuth.session?.user?.id ?? null;

  // La génération avance à CHAQUE nouvelle session et le statut retombe à
  // « idle » sur `resetContentSession` : les deux signaux de réconciliation.
  const contentSession = useSyncExternalStore(
    subscribeContentSession,
    getContentSessionSnapshot,
    getContentServerSnapshot,
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    // On attend l'hydratation du profil local : c'est lui qui porte `deviceId`,
    // exigé par l'échange d'une clé d'activation classique.
    if (!hydrated) return;
    // Tant que le SDK n'a pas rendu la main, on ne lance rien : le pont
    // repartira de lui-même à la transition (loading → authentifié).
    if (cloudAuth.status === "loading") return;

    const hadToken = hasContentSession();
    let cancelled = false;

    void ensureContentSession().then((result) => {
      if (cancelled) return;
      // Le droit est TOUJOURS dérivé du jeton courant, même s'il était déjà
      // présent : un jeton d'essai ou expiré ne promeut jamais « pro ».
      reconcileContentEntitlement();
      if (result.status !== "ready" || hadToken) return;
      // Jeton tout neuf : la page affichée a été rendue sans lui.
      void router.invalidate();
    });

    return () => {
      cancelled = true;
    };
  }, [status, userId, hydrated, cloudAuth.status, cloudUserId, router]);

  // Réconciliation sur les TRANSITIONS de la session de contenu : génération
  // incrémentée (nouveau jeton), statut retombé à « idle » (`resetContentSession`),
  // ou « none » (licence refusée). Aucune requête ici : on ne fait qu'aligner
  // le droit local sur le jeton réellement présent.
  useEffect(() => {
    if (typeof window === "undefined" || !hydrated) return;
    reconcileContentEntitlement();
  }, [hydrated, contentSession.status, contentSession.generation]);

  // Pull-to-refresh / retour du réseau : rejouer le pont, sans dupliquer la
  // logique de rafraîchissement des autres consommateurs.
  useEffect(() => {
    if (typeof window === "undefined" || !hydrated) return;
    return subscribeAppRefresh(() => {
      void ensureContentSession().then(() => reconcileContentEntitlement());
    });
  }, [hydrated]);

  // Expiration en cours de session : un minuteur retire le droit à l'heure
  // exacte du jeton, même si aucun autre événement ne relance le pont.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const plan = planContentEntitlement({ token: getTokenRaw() });
    if (plan.action !== "grant") return;
    const delay = plan.expiresAt - Date.now();
    if (delay <= 0 || delay > 2 ** 31 - 1) return;
    const timer = window.setTimeout(
      () => reconcileContentEntitlement(),
      delay + 1_000,
    );
    return () => window.clearTimeout(timer);
  }, [contentSession.generation, contentSession.status]);

  return null;
}
