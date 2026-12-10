/**
 * DEMANDE DE RAFRAÎCHISSEMENT APPLICATIVE (module partagé, sans I/O).
 *
 * Le pull-to-refresh (Session 10) simulait un retour du réseau en émettant un
 * faux événement `online`. C'était doublement trompeur : le navigateur n'était
 * pas revenu en ligne, et un auditeur tiers ne pouvait pas distinguer le geste
 * utilisateur d'un vrai `online`. On émet désormais un événement DÉDIÉ
 * (`optimus:refresh-requested`) et les consommateurs s'abonnent aux DEUX
 * signaux via `subscribeAppRefresh` : une seule logique, deux déclencheurs.
 */

/** Nom de l'événement DOM émis par une action explicite de l'utilisateur. */
export const APP_REFRESH_EVENT = "optimus:refresh-requested";

/** Demande un rafraîchissement (pull-to-refresh, bouton « réessayer »). */
export function requestAppRefresh(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(APP_REFRESH_EVENT));
}

/**
 * Abonne `listener` au retour du réseau ET aux demandes explicites.
 * `listener` peut être rappelé plusieurs fois (réseau instable + geste) ; la
 * déduplication reste la responsabilité du consommateur (sync dédupliquée,
 * `ensureContentSession` déjà en vol, etc.).
 */
export function subscribeAppRefresh(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const run = () => listener();
  window.addEventListener("online", run);
  window.addEventListener(APP_REFRESH_EVENT, run);
  return () => {
    window.removeEventListener("online", run);
    window.removeEventListener(APP_REFRESH_EVENT, run);
  };
}
