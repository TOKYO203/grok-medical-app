import { createServerFn } from "@tanstack/react-start";

/**
 * Indique si le Mobile Money (instructions officielles) est RÉELLEMENT
 * configuré sur ce déploiement.
 *
 * POURQUOI UNE FONCTION SERVEUR DÉDIÉE
 * `getPremiumPaymentInstructions` existe déjà mais exige une session ET une
 * référence de commande : elle ne peut pas répondre à une page publique avant
 * tout achat. On expose donc uniquement le booléen de `paymentConfiguration()`
 * (helpers.server.ts), sans recopier sa lecture d'environnement : c'est la même
 * source de vérité que le tunnel qui affichera (ou refusera) les coordonnées.
 *
 * Le jour où `MOBILE_MONEY_PROVIDER` / `MOBILE_MONEY_NUMBER` manquent, la page
 * l'apprend AVANT d'annoncer « Paiement ouvert ».
 */
export type MobileMoneyAvailability = {
  configured: boolean;
};

export const getMobileMoneyAvailability = createServerFn({ method: "GET" }).handler(
  async (): Promise<MobileMoneyAvailability> => {
    const { paymentConfiguration } = await import(
      "@/features/purchase/shared/helpers.server"
    );

    return { configured: paymentConfiguration().configured };
  },
);
