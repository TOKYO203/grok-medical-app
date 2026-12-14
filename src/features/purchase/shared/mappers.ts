/**
 * Mappers purs : conversion entre lignes SQL et objets de domaine.
 * Aucun side-effect, aucune dependance server-only.
 */
import type { PremiumPurchase } from "@/content/purchase-order";
import type { PurchaseRow } from "./types";

/** Convertit une ligne Postgres en `PremiumPurchase` type-safe. */
export function toPurchase(row: PurchaseRow): PremiumPurchase {
  return {
    reference: row.reference,
    offer: row.offer,
    specialty: row.specialty,
    deckNumber: Number(row.deck_number),
    product: row.product,
    label: row.label,
    amount: Number(row.amount),
    // La devise voyage avec le montant : sans elle, l'écran « Mes achats »
    // affichait « 1 899 Ar » pour une commande de 18,99 € (montant en centimes).
    currency: row.currency ?? null,
    status: row.status,
    proofAttached: Boolean(row.proof_attached),
    createdAt: new Date(row.created_at).getTime(),
    updatedAt: new Date(row.updated_at).getTime(),
  };
}

/** `timestamptz` (chaine ou Date) -> ISO 8601, `null` si absent. */
export function toIsoOrNull(value: string | Date | null): string | null {
  if (value === null) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}
