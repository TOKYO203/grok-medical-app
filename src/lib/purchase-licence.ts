/**
 * Pont entre une commande livrée (canal Mobile Money / MGA) et la table
 * `public.licences` lue par `/api/licenses/session`.
 *
 * Défaut D1 : la livraison n'écrivait que dans `activation_keys`, alors que le
 * pont de session ne lit QUE `public.licences`. L'acheteur recevait donc un 401
 * « Fiche réservée aux licences activées » sans issue.
 *
 * Module PUR (aucun import d'alias, aucune dépendance serveur) pour être testé
 * directement sous `node --test`.
 */

/** Préfixe stable de la clé d'idempotence d'une licence issue d'une commande. */
export const PURCHASE_LICENCE_HASH_PREFIX = "purchase:";

/** `licence_hash` de la licence d'une commande : `purchase:<reference>`. */
export function purchaseLicenceHash(reference: string): string {
  return `${PURCHASE_LICENCE_HASH_PREFIX}${reference}`;
}

export interface PurchaseLicenceSql {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
}

export interface PurchaseLicenceStatement {
  text: string;
  params: unknown[];
}

/**
 * Construit l'écriture `public.licences` d'une commande.
 *
 * - `user_id` vient de la commande elle-même (`purchase_orders.user_id`) ;
 * - `licence_hash` = `purchase:<reference>` (clé d'idempotence stable, comme
 *   `manual-<id>` et `lemonsqueezy:<order_id>`) ;
 * - `plan = 'premium'`, `status = 'active'`, `expires_at` = échéance passée en
 *   argument (la MÊME que `activation_keys`), `activated_at = now()` ;
 * - la garde `not exists` empêche tout doublon au rejeu, sans supposer un index
 *   unique (aucun n'est prouvé dans les docs) ;
 * - le filtre `po.status = 'delivered'` interdit d'écrire une licence pour une
 *   commande non livrée (non payée, rejetée ou remboursée).
 */
export function buildPurchaseLicenceInsert(
  reference: string,
  expiresAt: string,
): PurchaseLicenceStatement {
  const licenceHash = purchaseLicenceHash(reference);
  return {
    text: `insert into public.licences (
  user_id, licence_hash, plan, status, expires_at, activated_at
)
select po.user_id, $2, 'premium', 'active', $3::timestamptz, now()
  from purchase_orders po
 where po.reference = $1
   and po.status = 'delivered'
   and not exists (
     select 1 from public.licences existing
      where existing.licence_hash = $2
   )`,
    params: [reference, licenceHash, expiresAt],
  };
}

export interface PurchaseLicenceWriteResult {
  ok: boolean;
  error?: string;
}

/**
 * Écrit la licence sans JAMAIS faire échouer la livraison déjà actée.
 *
 * Une panne (colonne absente, RLS, base indisponible) est journalisée avec sa
 * cause et renvoyée en `{ ok: false }` ; l'exception n'est jamais propagée.
 */
export async function writePurchaseLicence(
  sql: PurchaseLicenceSql,
  reference: string,
  expiresAt: string,
  log: (message: string) => void = (message) => console.error(message),
): Promise<PurchaseLicenceWriteResult> {
  const statement = buildPurchaseLicenceInsert(reference, expiresAt);
  try {
    await sql.query(statement.text, statement.params);
    return { ok: true };
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    log(
      `[purchase-licence] écriture public.licences impossible pour ${reference} (cause: ${cause})`,
    );
    return { ok: false, error: cause };
  }
}
