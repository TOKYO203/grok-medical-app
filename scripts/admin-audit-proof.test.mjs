import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const [
  migration,
  uploadRoute,
  storage,
  purchaseServer,
  reportsAdmin,
  licencesAdmin,
  auditServer,
  auditModel,
  adminLogin,
  adminVerify,
  adminPurchases,
  adminJournal,
  premiumFlow,
  migrateRoute,
  migrateBundle,
  deployWorkflow,
] = await Promise.all([
  read("../migrations/0025_admin_audit_and_payment_proofs.sql"),
  read("../src/routes/api.purchase-proof.ts"),
  read("../src/server/payment-proof-storage.server.ts"),
  read("../src/lib/purchase-orders.ts"),
  read("../src/lib/content-reports-admin.ts"),
  read("../src/lib/activation-keys-admin.ts"),
  read("../src/lib/admin/audit.server.ts"),
  read("../src/lib/admin/audit.ts"),
  read("../src/routes/admin-login.tsx"),
  read("../src/routes/api.admin-verify.ts"),
  read("../src/routes/admin-achats.tsx"),
  read("../src/routes/admin-journal.tsx"),
  read("../src/components/premium-purchase-flow.tsx"),
  read("../src/routes/api.admin-migrate.ts"),
  read("../src/server/migrations-bundle.server.ts"),
  read("../.github/workflows/deploy-worker.yml"),
]);

const code = (source) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test("la migration ajoute une preuve privée et un journal d'audit", () => {
  assert.match(migration, /proof_object_path/);
  assert.match(migration, /proof_content_type/);
  assert.match(migration, /proof_size/);
  assert.match(migration, /create table if not exists backoffice_audit_log/i);
  assert.match(migration, /actor text not null/i);
  assert.match(migration, /result in \('success', 'error'\)/i);
});

test("l'upload de preuve est authentifié, lié à la commande et privé", () => {
  assert.match(uploadRoute, /requireUserId\(/);
  assert.match(uploadRoute, /ownedPurchase\(sql, reference, userId\)/);
  assert.match(uploadRoute, /status !== "proof_ready"/);
  assert.match(uploadRoute, /crypto\.subtle\.digest\("SHA-256"/);
  assert.match(uploadRoute, /uploadPaymentProof\(\{ key, bytes, contentType \}\)/);
  // Le digest vient du serveur, jamais du corps de la requête.
  assert.doesNotMatch(uploadRoute, /form\.get\("digest"\)/);
  // Aucune URL publique de repli.
  assert.doesNotMatch(code(uploadRoute), /getPublicUrl|object\/public/i);
});

test("le stockage crée un bucket privé et signe des URL courtes", () => {
  assert.match(storage, /public: false/);
  assert.match(storage, /object\/sign/);
  assert.match(storage, /expiresIn/);
  assert.match(storage, /Math\.max\(15, Math\.min\(300/);
  assert.doesNotMatch(code(storage), /object\/public|getPublicUrl/i);
});

test("la preuve n'est ouvrable que par un admin et l'accès est audité", () => {
  assert.match(purchaseServer, /getPaymentProofUrl = createServerFn/);
  assert.match(purchaseServer, /assertPurchaseOperator\(data\.adminKey\)/);
  assert.match(purchaseServer, /signedPaymentProofUrl\(row\.proof_object_path, 60\)/);
  assert.match(purchaseServer, /action: "payment_proof\.view"/);
  assert.match(purchaseServer, /proofAvailable: Boolean\(row\.proof_object_path\)/);
  // Le chemin brut n'est jamais renvoyé par la liste admin.
  assert.doesNotMatch(purchaseServer, /proofObjectPath:/);
});

test("les actions signalements, licences et achats écrivent backoffice_audit_log", () => {
  for (const source of [reportsAdmin, licencesAdmin, purchaseServer]) {
    assert.match(source, /recordAdminAction\(/);
  }
  assert.match(reportsAdmin, /action: "report\.status"/);
  assert.match(licencesAdmin, /action: "licence\.issue"/);
  assert.match(licencesAdmin, /action: "licence\.revoke"/);
  assert.match(purchaseServer, /action: `purchase\.\$\{data\.decision\}`/);
  // Aucun secret dans le journal.
  assert.doesNotMatch(auditServer, /key_hash|LICENSE_SIGNING|privateKey|signedURL/i);
});

test("le journal ne renvoie pas de secret et reste protégé par la session admin", () => {
  assert.match(auditModel, /requireAdminKey\(data\.adminKey, "admin-journal"/);
  assert.match(auditModel, /select id::text as id, actor, action, object_type, object_id, result, metadata, created_at/);
  assert.match(adminJournal, /listAdminActions/);
  assert.doesNotMatch(adminJournal, /key_hash|signedURL|proofDigest/i);
});

test("l'identité opérateur est exigée, validée côté serveur et portée par le jeton", () => {
  assert.match(adminLogin, /Email opérateur/);
  assert.match(adminLogin, /operator: actor/);
  assert.match(adminLogin, /data\.actor \?\? actor/);
  assert.match(adminVerify, /adminEmailAllowlist\(\)/);
  assert.match(adminVerify, /allowed\.includes\(operator\)/);
  assert.match(adminVerify, /signAdminSessionToken\(Date\.now\(\), operator\)/);
  assert.match(adminVerify, /actor: operator/);
});

test("l'achat dépose la preuve avant la vérification et le fallback reste honnête", () => {
  assert.match(premiumFlow, /fetch\("\/api\/purchase-proof"/);
  assert.match(premiumFlow, /uploaded\.ok/);
  assert.match(premiumFlow, /already_used/);
  assert.match(adminPurchases, /Ouvrir la preuve \(60 s\)/);
  assert.match(adminPurchases, /proofAvailable/);
  assert.match(adminPurchases, /aucun fichier stocké/i);
});

test("le migrateur embarqué est token-gardé et n'exécute que le bundle >= 0025", () => {
  assert.match(migrateRoute, /process\.env\.MIGRATION_TOKEN/);
  assert.match(migrateRoute, /timingSafeEqual/);
  assert.match(migrateRoute, /x-migration-token/);
  assert.match(migrateRoute, /bundledAppMigrations/);
  assert.match(migrateRoute, /0025_admin_audit_and_payment_proofs\.sql/);
  assert.match(migrateRoute, /create table if not exists _migrations/);
  // Aucun SQL arbitraire du corps de requête.
  assert.doesNotMatch(migrateRoute, /request\.json\(\).*sql|formData\(\).*sql/is);
  assert.match(migrateBundle, /import\.meta\.glob\("\.\.\/\.\.\/migrations\/\*\.sql"/);
});

test("le déploiement pousse le jeton et appelle le migrateur après le Worker", () => {
  assert.match(deployWorkflow, /Push migration token \(MIGRATION_TOKEN\)/);
  assert.match(deployWorkflow, /wrangler secret put MIGRATION_TOKEN/);
  assert.match(deployWorkflow, /Apply pending database migrations \(via Worker\)/);
  assert.match(deployWorkflow, /\/api\/admin-migrate/);
  assert.match(deployWorkflow, /x-migration-token: \$MIGRATION_TOKEN/);
  // L'ancien migrateur qui dépendait du DATABASE_URL du runner est retiré.
  assert.doesNotMatch(deployWorkflow, /run: npm run db:migrate/);
});

