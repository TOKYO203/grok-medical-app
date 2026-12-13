/**
 * SIGNAUX DE RAFRAÎCHISSEMENT APPLICATIFS (module partagé, sans I/O).
 *
 * Deux signaux distincts, et deux abonnements distincts — c'est volontaire :
 *
 *  - `online`            = ÉTAT RÉSEAU. Le navigateur (ou `AppResumeBridge`,
 *                          qui rediffuse un `online` réel au retour de
 *                          suspension) constate que le réseau est revenu.
 *                          Consommé par `subscribeOnline`.
 *  - `optimus:refresh-requested` = GESTE UTILISATEUR (pull-to-refresh, bouton
 *                          « réessayer »). Ce n'est PAS un retour réseau : un
 *                          auditeur tiers ne doit pas le confondre avec un
 *                          `online` authentique. Consommé par
 *                          `subscribeAppRefresh`.
 *
 * Historique : le pull-to-refresh (Session 10) simulait un retour du réseau en
 * émettant un faux `online`. Puis `subscribeAppRefresh` s'abonnait aux DEUX
 * signaux. Résultat : un consommateur qui écoutait aussi explicitement
 * `online` s'exécutait deux fois au retour du réseau, et chaque consommateur
 * héritait d'une dépendance réseau implicite. Désormais chaque helper
 * n'écoute qu'UN signal : pas de double rafraîchissement possible.
 */

/** Nom de l'événement DOM émis par une action explicite de l'utilisateur. */
export const APP_REFRESH_EVENT = "optimus:refresh-requested";

/** Demande un rafraîchissement (pull-to-refresh, bouton « réessayer »). */
export function requestAppRefresh(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(APP_REFRESH_EVENT));
}

/**
 * Abonne `listener` aux DEMANDES EXPLICITES uniquement (`APP_REFRESH_EVENT`).
 * Ce helper ne réagit PAS au retour du réseau : un module qui a besoin du
 * `online` réel utilise `subscribeOnline` (ou, dans un composant qui doit
 * prouver son écoute réseau, un `window.addEventListener("online", …)`
 * explicite).
 */
export function subscribeAppRefresh(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const run = () => listener();
  window.addEventListener(APP_REFRESH_EVENT, run);
  return () => {
    window.removeEventListener(APP_REFRESH_EVENT, run);
  };
}

/**
 * Abonne `listener` au RETOUR DU RÉSEAU uniquement (`online`).
 * `listener` peut être rappelé plusieurs fois si le réseau oscille ; la
 * déduplication reste la responsabilité du consommateur (sync déjà en vol,
 * etc.). Ne couvre volontairement pas les gestes utilisateur.
 */
export function subscribeOnline(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const run = () => listener();
  window.addEventListener("online", run);
  return () => {
    window.removeEventListener("online", run);
  };
}
