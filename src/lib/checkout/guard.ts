/**
 * Garde du handler de paiement par carte — un 503 JSON, jamais une page d'erreur.
 *
 * POURQUOI CE MODULE (défaut du 2026-12-13)
 * `src/routes/api.checkout.lemonsqueezy.ts` appelait `rateLimitRequest` HORS
 * `try/catch`. Or ce limiteur lève (`RATE_LIMIT_SALT must be configured in
 * production`) en production quand le sel manque. Résultat : le client recevait
 * la page d'erreur HTML du framework au lieu du JSON que son bouton sait lire —
 * et l'écran affichait « vérifiez votre connexion » pour une erreur serveur.
 *
 * La garde est isolée ici pour être testable sans route ni framework : on lui
 * donne une fonction qui lève, elle doit rendre un 503 JSON stable.
 */

/** Corps unique renvoyé quand une panne INTERNE empêche d'ouvrir le paiement. */
export const CHECKOUT_INTERNAL_FAILURE = {
  error: "checkout_unavailable",
  reason: "internal",
} as const;

/** Réponse JSON 503 — même en-têtes que les autres réponses de la route. */
export function checkoutUnavailableResponse(): Response {
  return new Response(JSON.stringify(CHECKOUT_INTERNAL_FAILURE), {
    status: 503,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

/**
 * Exécute le handler et convertit TOUTE exception en 503 `reason: "internal"`.
 *
 * Le détail reste dans les journaux du serveur : au client, uniquement le code
 * grossier (ni message de driver, ni nom de variable d'environnement).
 */
export async function guardCheckoutHandler(
  run: () => Promise<Response>,
  log: (message: string, error: unknown) => void = (message, error) => console.error(message, error),
): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    log("[checkout/lemonsqueezy] handler interrompu", error);
    return checkoutUnavailableResponse();
  }
}
