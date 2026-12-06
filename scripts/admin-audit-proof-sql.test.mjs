/**
 * Garde-fou : la migration 0025 (preuve privée + journal d'audit) est exécutée
 * sur un PostgreSQL embarqué (PGlite), deux fois, pour prouver qu'elle est
 * valide et idempotente. Aucune connexion réseau.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const SQL = readFileSync("migrations/0025_admin_audit_and_payment_proofs.sql", "utf8");

async function freshDb() {
  const db = new PGlite();
  await db.exec(`
    create table purchase_orders (
      reference text primary key,
      status text not null default 'created',
      updated_at timestamptz not null default now()
    );
  `);
  return db;
}

test("0025 s'applique deux fois et crée les colonnes de preuve privée", async () => {
  const db = await freshDb();
  try {
    await db.exec(SQL);
    await db.exec(SQL);

    const columns = await db.query(
      `select column_name from information_schema.columns
        where table_name = 'purchase_orders'
          and column_name like 'proof_%'
        order by column_name`,
    );
    assert.deepEqual(
      columns.rows.map((row) => row.column_name),
      ["proof_content_type", "proof_object_path", "proof_size", "proof_uploaded_at"],
    );

    const tables = await db.query(
      `select table_name from information_schema.tables
        where table_name = 'backoffice_audit_log'`,
    );
    assert.equal(tables.rows.length, 1);
  } finally {
    await db.close();
  }
});

test("backoffice_audit_log accepte une action valide et refuse un résultat inconnu", async () => {
  const db = await freshDb();
  try {
    await db.exec(SQL);
    await db.query(
      `insert into backoffice_audit_log (actor, action, object_type, object_id, result, metadata)
       values ($1,$2,$3,$4,$5,$6::jsonb)`,
      [
        "operateur@example.com",
        "report.status",
        "content_report",
        "5c1a6a5e-0000-4000-8000-000000000000",
        "success",
        JSON.stringify({ status: "resolved" }),
      ],
    );
    const rows = await db.query(
      `select actor, action, result, metadata from backoffice_audit_log`,
    );
    assert.equal(rows.rows.length, 1);
    assert.equal(rows.rows[0].actor, "operateur@example.com");

    await assert.rejects(() =>
      db.query(
        `insert into backoffice_audit_log (actor, action, object_type, object_id, result)
         values ($1,$2,$3,$4,$5)`,
        ["x", "y", "z", "id", "maybe"],
      ),
    );
  } finally {
    await db.close();
  }
});

test("le chemin de preuve n'est jamais exposé dans une URL publique", () => {
  assert.match(SQL, /proof_object_path/);
  assert.doesNotMatch(SQL, /public[_\s-]?url/i);
});
