import { createFileRoute, Link } from "@tanstack/react-router";
import { describePaymentReturn, type PaymentReturnSearch } from "@/lib/checkout/payment-return";

/**
 * Retour du prestataire de paiement (carte OU Mobile Money).
 *
 * La page ne décide RIEN : `describePaymentReturn` (module pur, testé) choisit
 * le texte selon le canal (`provider`) et l'issue (`status`). Auparavant elle ne
 * parlait que de Mobile Money, y compris pour un paiement par carte.
 */

function readParam(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export const Route = createFileRoute("/paiement-retour")({
  validateSearch: (search: Record<string, unknown>): PaymentReturnSearch => ({
    status: readParam(search.status),
    payment_id: readParam(search.payment_id),
    provider: readParam(search.provider),
  }),
  component: PaiementRetour,
});

function PaiementRetour() {
  const view = describePaymentReturn(Route.useSearch());

  return (
    <main className="mx-auto max-w-xl px-4 py-16 text-center">
      <h1 className="text-3xl font-semibold mb-4">{view.title}</h1>
      <p className="text-lg mb-3">{view.message}</p>
      <p className="text-sm text-neutral-600 mb-6">{view.detail}</p>
      <p className="text-sm text-neutral-600 mb-8">
        {view.referenceLabel} : <code>{view.reference}</code>
      </p>
      <Link
        to="/tarifs"
        className="inline-block px-6 py-3 rounded-lg bg-[#5B21B6] text-white hover:bg-[#43189A]"
      >
        Retour à mes offres
      </Link>
    </main>
  );
}
