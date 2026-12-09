/**
 * Vestige de préparation locale (UX-01B) — MODULE INERTE, SANS ROUTE.
 *
 * Historique : ce fichier contenait une route de préparation locale
 * (`/ux-preview`) utilisée pour une capture du dashboard. La route a été
 * supprimée du produit, mais le fichier est resté sur le disque alors que
 * `src/routeTree.gen.ts` continuait de le référencer — provoquant l'échec de
 * la CI (l'arbre de routes importait une route absente du dépôt).
 *
 * État actuel : ce module ne déclare AUCUNE route (`createFileRoute` absent),
 * n'exporte AUCUN composant, n'importe AUCUN routeur, ne produit AUCUN effet de
 * bord, n'accède NI à `localStorage` NI à un store, et ne contient AUCUN secret.
 * Il n'expose donc plus de route : `routes:generate` ne l'inscrit plus dans
 * `src/routeTree.gen.ts`.
 *
 * Suppression : ce fichier est un vestige inerte à supprimer par un humain
 * (aucun outil de suppression de fichier n'est disponible ici).
 */
export {};
