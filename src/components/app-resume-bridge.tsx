import { useEffect, useRef } from "react";

const RESUME_THROTTLE_MS = 3_000;

/**
 * REPRISE APRÈS SUSPENSION (PWA mobile / onglet remis au premier plan).
 *
 * Un navigateur mobile peut suspendre l'app sans changer l'état réseau : au
 * retour, le système n'émet aucun événement `online`, alors que le réseau est
 * bien revenu. On rediffuse donc explicitement un `online` — mais SEULEMENT si
 * `navigator.onLine === true`, c'est-à-dire si le navigateur est réellement en
 * ligne à cet instant. Hors ligne, on n'émet RIEN : aucun faux `online`, donc
 * aucun bandeau « Connexion rétablie » ni rafraîchissement mensonger.
 *
 * POURQUOI PAS AUSSI `optimus:refresh-requested` ?
 * `subscribeAppRefresh` (src/lib/app-events.ts) s'abonne aux DEUX signaux
 * (`online` + `optimus:refresh-requested`) et sert de point d'entrée unique aux
 * consommateurs : boucle de sync (`startSyncLoop`, src/lib/sync-engine.ts),
 * achats, offre Pro, classement, session de contenu et révocation de licence.
 * Émettre les deux ici appellerait chaque consommateur deux fois par reprise
 * (double synchronisation, double rafraîchissement). On n'émet donc qu'un seul
 * signal — le `online` réel, qui est aussi porteur de l'information réseau.
 * `optimus:refresh-requested` reste réservé aux gestes explicites de
 * l'utilisateur (pull-to-refresh, bouton « réessayer »), qui ne sont pas des
 * retours réseau et ne doivent pas se faire passer pour tels.
 *
 * Le throttle `RESUME_THROTTLE_MS` reste partagé par `focus`, `pageshow` et
 * `visibilitychange` : une reprise qui déclenche les trois n'émet qu'une fois.
 */
export function AppResumeBridge() {
  const lastRefresh = useRef(0);

  useEffect(() => {
    const refreshOnlineWorkflows = () => {
      // Pas de réseau réel : on ne simule rien.
      if (navigator.onLine !== true) return;
      const now = Date.now();
      if (now - lastRefresh.current < RESUME_THROTTLE_MS) return;
      lastRefresh.current = now;
      // Reprise réseau RÉELLE (le navigateur est en ligne), pas une simulation :
      // les auditeurs tiers peuvent s'y fier comme à un `online` authentique.
      window.dispatchEvent(new Event("online"));
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") refreshOnlineWorkflows();
    };

    window.addEventListener("focus", refreshOnlineWorkflows);
    window.addEventListener("pageshow", refreshOnlineWorkflows);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("focus", refreshOnlineWorkflows);
      window.removeEventListener("pageshow", refreshOnlineWorkflows);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return null;
}
