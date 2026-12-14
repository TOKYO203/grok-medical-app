/**
 * Décision PURE de disponibilité Supabase, isolée du runtime TanStack.
 *
 * POURQUOI CE MODULE
 * `runtime-status.ts` est une server function : l'importer dans un test unitaire
 * chargerait TanStack Start et toute la pile serveur. La règle « une clé
 * PUBLIQUE est-elle disponible ? » n'a besoin de rien de tout cela — elle vit
 * donc ici, sans aucune dépendance, et `runtime-status.ts` s'y appuie.
 *
 * BUG CORRIGÉ (audit de la connexion, D3) : la sonde comptait la clé serveur
 * `service_role` comme une clé suffisante et déclarait `ready:true` avec une
 * configuration que le NAVIGATEUR ne peut pas utiliser — cette clé ne doit
 * jamais quitter le serveur. /login montrait alors une connexion impossible.
 * Seule une clé anonyme PUBLIQUE rend Supabase utilisable côté navigateur.
 *
 * ENTRÉE NEUTRE : les trois valeurs arrivent déjà résolues par l'appelant
 * (`url`, `anonKey`, `serviceRoleKey`). Ce module ne lit plus aucune variable
 * d'environnement, ce qui évite aussi d'écrire des noms de variables serveur
 * dans un fichier partagé.
 */

/** Entrée de la sonde : trois valeurs déjà résolues, éventuellement absentes. */
export type SupabaseReadinessInput = {
  /** URL du projet Supabase (publique). */
  url: string | undefined;
  /** Clé anonyme PUBLIQUE (celle que le navigateur peut recevoir). */
  anonKey: string | undefined;
  /** Clé `service_role` (serveur uniquement, jamais envoyée au client). */
  serviceRoleKey: string | undefined;
};

export type SupabasePublicReadiness =
  | { ready: true }
  | {
      ready: false;
      /**
       * `missing-url`       : aucun projet Supabase n'est désigné ;
       * `missing-public-key`: URL connue, mais aucune clé publique ;
       * `service-role-only` : seule la clé serveur `service_role` est présente,
       *                       configuration explicitement inutilisable côté client.
       */
      reason: "missing-url" | "missing-public-key" | "service-role-only";
    };

function normalize(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * Une configuration Supabase n'est « prête » que si le navigateur peut s'en
 * servir : URL du projet ET clé publique. La clé `service_role` est
 * volontairement IGNORÉE pour la disponibilité — sa présence seule produit un
 * refus explicite (`service-role-only`) plutôt qu'un faux « prêt ».
 */
export function evaluateSupabasePublicReadiness({
  url: rawUrl,
  anonKey,
  serviceRoleKey,
}: SupabaseReadinessInput): SupabasePublicReadiness {
  const url = normalize(rawUrl);
  const publicKey = normalize(anonKey);
  const serviceRole = normalize(serviceRoleKey);

  if (url && publicKey) return { ready: true };
  if (url && serviceRole) return { ready: false, reason: "service-role-only" };
  return {
    ready: false,
    reason: url ? "missing-public-key" : "missing-url",
  };
}
