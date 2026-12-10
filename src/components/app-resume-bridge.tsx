import { useEffect, useRef } from "react";
import { requestAppRefresh } from "@/lib/app-events";

const RESUME_THROTTLE_MS = 3_000;

/**
 * Mobile browsers can suspend a PWA without changing network state. When the
 * app returns to the foreground, request one applicative refresh so sync,
 * purchase refreshes and revocation checks can resume without duplicating each
 * feature's lifecycle logic.
 *
 * QA L5-5 : on n'émet plus un faux événement `online` (le navigateur n'est pas
 * revenu en ligne) mais `optimus:refresh-requested`, écouté par les mêmes
 * consommateurs via `subscribeAppRefresh`.
 */
export function AppResumeBridge() {
  const lastRefresh = useRef(0);

  useEffect(() => {
    const refreshOnlineWorkflows = () => {
      if (!navigator.onLine) return;
      const now = Date.now();
      if (now - lastRefresh.current < RESUME_THROTTLE_MS) return;
      lastRefresh.current = now;
      requestAppRefresh();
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
