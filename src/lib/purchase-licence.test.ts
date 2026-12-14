import assert from "node:assert/strict";
import test from "node:test";

import {
  PURCHASE_LICENCE_HASH_PREFIX,
  buildPurchaseLicenceInsert,
  purchaseLicenceHash,
  writePurchaseLicence,
} from "./purchase-licence.ts";

/* ============================================================================
   Défaut D1 — un achat Mobile Money (MGA) livré doit produire une ligne dans
   `public.licences`, la seule table lue par `/api/licenses/session`.
   ============================================================================ */

const REFERENCE = "CMD-SUB-1-ABCDEF01";
const EXPIRES_AT = "2027-03-14T12:00:00.000Z";

test("la clé d'idempotence est 'purchase:<reference>'", () => {
  assert.equal(PURCHASE_LICENCE_HASH_PREFIX, "purchase:");
  assert.equal(purchaseLicenceHash(REFERENCE), `purchase:${REFERENCE}`);
});

test("le SQL écrit user_id, licence_hash, plan premium, status active, expires_at et activated_at", () => {
  const { text, params } = buildPurchaseLicenceInsert(REFERENCE, EXPIRES_AT);

  assert.match(text, /insert into public\.licences\s*\(/i);
  for (const column of [
    "user_id",
    "licence_hash",
    "plan",
    "status",
    "expires_at",
    "activated_at",
  ]) {
    assert.match(text, new RegExp(`\\b${column}\\b`), `colonne manquante: ${column}`);
  }
  assert.match(text, /'premium'/);
  assert.match(text, /'active'/);
  assert.match(text, /now\(\)/);
  // user_id vient de la commande elle-même, jamais du client.
  assert.match(text, /select\s+po\.user_id/i);
  // expires_at est paramétré (même échéance que activation_keys).
  assert.match(text, /\$3::timestamptz/);
  // Idempotence sans index unique prouvé : garde NOT EXISTS, pas de ON CONFLICT.
  assert.match(text, /not exists/i);
  assert.match(text, /existing\.licence_hash\s*=\s*\$2/);
  assert.doesNotMatch(text, /on conflict/i);
  // Aucune licence pour une commande non livrée / remboursée.
  assert.match(text, /po\.status\s*=\s*'delivered'/);
  assert.doesNotMatch(text, /'refunded'/i);

  assert.deepEqual(params, [REFERENCE, `purchase:${REFERENCE}`, EXPIRES_AT]);
});

test("writePurchaseLicence exécute l'insert avec les paramètres attendus", async () => {
  const calls: Array<{ text: string; params: unknown[] }> = [];
  const result = await writePurchaseLicence(
    {
      query: async <T>(text: string, params: unknown[] = []) => {
        calls.push({ text, params });
        return [] as T[];
      },
    },
    REFERENCE,
    EXPIRES_AT,
  );

  assert.equal(result.ok, true);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].params, [REFERENCE, `purchase:${REFERENCE}`, EXPIRES_AT]);
  assert.match(calls[0].text, /insert into public\.licences/i);
});

test("un échec de l'écriture licences est journalisé avec sa cause et ne lève pas", async () => {
  const logged: string[] = [];
  const result = await writePurchaseLicence(
    {
      query: async () => {
        throw new Error('column "licence_hash" does not exist');
      },
    },
    REFERENCE,
    EXPIRES_AT,
    (message) => logged.push(message),
  );

  assert.equal(result.ok, false);
  assert.equal(result.error, 'column "licence_hash" does not exist');
  assert.equal(logged.length, 1);
  assert.match(logged[0], /public\.licences/);
  assert.match(logged[0], new RegExp(REFERENCE));
  assert.match(logged[0], /licence_hash/);
});

test("un échec licences n'empêche pas l'écriture activation_keys et ne transforme pas la livraison en échec", async () => {
  // Séquence réelle de livraison : la requête commande + activation_keys est
  // exécutée d'abord ; l'écriture licences vient APRÈS et peut échouer.
  const executed: string[] = [];
  const sql = {
    query: async <T>(text: string, _params?: unknown[]) => {
      if (/insert into activation_keys/i.test(text)) {
        executed.push("activation_keys");
        return [{ id: "key-1", expires_at: EXPIRES_AT }] as T[];
      }
      if (/insert into public\.licences/i.test(text)) {
        executed.push("licences");
        throw new Error("permission denied for table licences");
      }
      throw new Error(`requête inattendue: ${text.slice(0, 40)}`);
    },
  };

  // 1. la livraison (commande + activation_keys) a bien été écrite.
  await sql.query("insert into activation_keys (key_hash) values ($1)", ["hash"]);

  // 2. l'écriture licences échoue sans propager.
  const logged: string[] = [];
  const result = await writePurchaseLicence(sql, REFERENCE, EXPIRES_AT, (m) => logged.push(m));

  assert.deepEqual(executed, ["activation_keys", "licences"]);
  assert.equal(result.ok, false);
  assert.match(result.error ?? "", /permission denied/);
  assert.equal(logged.length, 1);
  assert.match(logged[0], /permission denied for table licences/);
});
