/**
 * `POST /api/checkout/ariari` — endpoint DÉSACTIVÉ (410 Gone).
 *
 * Cette route créait un paiement Mobile Money sans jamais générer de référence
 * `CMD-…` : le webhook Ariari ne pouvait donc pas rattacher le paiement à une
 * commande, et aucun acheteur n'aurait été livré. Aucun appelant ne l'utilise
 * (le tunnel actif passe par Lemon Squeezy).
 *
 * On conserve le fichier — et donc le chemin de route — pour que le client
 * reçoive une réponse explicite au lieu d'un 404, mais le handler ne fait plus
 * AUCUN appel réseau et AUCUNE écriture.
 */
import { createFileRoute } from "@tanstack/react-router";

function gone(): Response {
  return Response.json({ error: "gone" }, { status: 410 });
}

export const Route = createFileRoute("/api/checkout/ariari")({
  server: {
    handlers: {
      GET: gone,
      POST: gone,
    },
  },
});
