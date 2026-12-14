/**
 * Erreurs d'autorisation partagées et règle du repli « utilisateur de dev ».
 *
 * POURQUOI CE MODULE
 * `verify.server.ts` importe Better Auth, `pg`, PGlite et le runtime TanStack :
 * l'importer dans un test unitaire chargerait toute cette pile (et `import.meta.glob`,
 * que Node ne sait pas exécuter). Ces éléments n'ont aucune dépendance, sont
 * donc testables directement, et `verify.server.ts` les ré-exporte — son contrat
 * public reste inchangé.
 *
 * D7 : dans le chemin « auth désactivée + DATABASE_URL présente », le code
 * levait une `Error` générique. Un loader SSR affichait alors un échec opaque au
 * lieu de « reconnectez-vous ». On lève désormais l'erreur typée 401 déjà
 * utilisée partout ailleurs, tout en journalisant la cause côté serveur — le
 * fail-closed est conservé (aucun utilisateur de dev partagé sur une vraie base).
 */

/**
 * Thrown by `requireUserId` when the caller has no valid session. Carries
 * `status: 401`; the message is a stable contract — match
 * `err.message === "Unauthorized"` client-side to send the visitor to sign-in.
 */
export class UnauthorizedError extends Error {
  readonly status = 401;
  constructor() {
    super("Unauthorized");
    this.name = "UnauthorizedError";
  }
}

/**
 * L'identité n'a pas pu être VÉRIFIÉE (Supabase ne répond pas).
 *
 * Distinct de `UnauthorizedError` à dessein : renvoyer 401 ferait afficher
 * « reconnectez-vous » alors que la session est parfaitement valide et que la
 * seule chose en cause est une panne passagère. `status: 503` dit « réessayez ».
 */
export class IdentityUnavailableError extends Error {
  readonly status = 503;
  constructor() {
    super("La vérification du compte est momentanément indisponible. Réessayez dans un instant.");
    this.name = "IdentityUnavailableError";
  }
}

/** Dev fallback user id, used only when auth is disabled (VITE_AUTH_ENABLED=false). */
export const DEV_USER_ID = "dev-user";

/**
 * Fail closed : avec une vraie base, l'absence d'authentification ne doit JAMAIS
 * devenir un utilisateur de dev partagé. On lève l'erreur d'autorisation typée
 * (401) pour que l'appelant affiche « reconnectez-vous », et on journalise la
 * cause réelle côté serveur.
 *
 * `log` est injectable pour que le test unitaire n'écrive pas dans stderr.
 */
export function resolveDevFallbackUserId(
  isDatabaseConfigured: boolean,
  log: (message: string) => void = console.error,
): string {
  if (isDatabaseConfigured) {
    log(
      "[auth] Auth is disabled (VITE_AUTH_ENABLED=false) but DATABASE_URL is set — " +
        "refusing to fall back to the shared dev user against a real database.",
    );
    throw new UnauthorizedError();
  }
  return DEV_USER_ID;
}
