import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const [
  cockpit,
  overviewServer,
  purchasesPage,
  reportsPage,
  licencesPage,
  serverOrders,
  licencesAdmin,
  purchaseTypes,
  reportsAdmin,
] = await Promise.all([
  read("../src/routes/admin.tsx"),
  read("../src/lib/admin/overview.ts"),
  read("../src/routes/admin-achats.tsx"),
  read("../src/routes/admin-reports.tsx"),
  read("../src/routes/admin-licences.tsx"),
  read("../src/lib/purchase-orders.ts"),
  read("../src/lib/activation-keys-admin.ts"),
  read("../src/features/purchase/shared/types.ts"),
  read("../src/lib/content-reports-admin.ts"),
]);

test("le cockpit exige la garde admin AVANT toute lecture SQL", () => {
  assert.match(overviewServer, /requireAdminKey\(data\.adminKey, "admin-overview"/);
  const guard = overviewServer.indexOf("await requireAdminKey");
  const sql = overviewServer.indexOf("await getSql");
  assert.ok(guard >= 0 && sql > guard, "requireAdminKey doit précéder getSql");
});

test("les compteurs du cockpit sont branchés sur la server fn réelle", () => {
  assert.match(cockpit, /getAdminOverview\(\{ data: \{ adminKey \} \}\)/);
  assert.match(cockpit, /counts\.paymentsToVerify|card\.key|counts\[card\.key\]/);
  assert.match(cockpit, /counts\.licencesExpired/);
  assert.match(cockpit, /counts\.licencesExpiringSoon/);
  assert.doesNotMatch(cockpit, /750|12 cas|statistiques codées/i);
});

test("chaque bloc du cockpit ouvre la liste filtrée correspondante", () => {
  assert.match(cockpit, /\/admin-achats\?status=verification_pending/);
  assert.match(cockpit, /\/admin-achats\?status=payment_verified/);
  assert.match(cockpit, /\/admin-reports\?status=new/);
  assert.match(cockpit, /\/admin-licences\?filter=expired/);
  assert.match(cockpit, /\/admin-licences\?filter=expiring/);
});

test("les états vides sont explicites dans le cockpit et les listes", () => {
  for (const page of [cockpit, purchasesPage, reportsPage, licencesPage]) {
    assert.match(page, /Aucun|Rien à traiter|Aucune/);
  }
  assert.match(cockpit, /Aucun élément à traiter/);
});

test("les actions sensibles demandent une confirmation explicite", () => {
  assert.match(purchasesPage, /window\.confirm\(/);
  assert.match(purchasesPage, /Rejeter la commande/);
  assert.match(purchasesPage, /Rembourser la commande/);
  assert.match(reportsPage, /window\.confirm\(/);
  assert.match(licencesPage, /window\.confirm\(/);
  assert.match(licencesPage, /Révoquer la licence/);
});

test("la livraison reste distincte et impossible avant validation serveur", () => {
  assert.match(serverOrders, /if \(current\.status !== "payment_verified"\) \{/);
  assert.match(serverOrders, /Le paiement doit être validé avant livraison/);
  assert.match(purchasesPage, /Marquer livré/);
  assert.match(purchasesPage, /Valider le paiement/);
  // Le bouton livrer n'est rendu que pour payment_verified.
  assert.match(purchasesPage, /purchase\.status === "payment_verified"/);
});

test("la preuve de paiement n'est jamais présentée comme consultable sans fichier", () => {
  assert.match(purchasesPage, /espace privé/);
  assert.match(purchasesPage, /un digest ne permet pas de lire un reçu/i);
  assert.match(purchasesPage, /aucun fichier stocké/i);
  // Aucune URL publique de preuve, aucun contenu de reçu dans la page.
  assert.doesNotMatch(purchasesPage, /receipt_url|proof_url|object\/public|getPublicUrl|https?:\/\//i);
  assert.doesNotMatch(purchasesPage, /<img/i);
  // La réponse admin ne transporte que le digest, jamais un contenu.
  assert.match(purchaseTypes, /proofDigest: string \| null/);
  assert.doesNotMatch(purchaseTypes, /proof(Content|Url|Base64)/i);
});

test("l'overview ne renvoie ni digest, ni référence de transaction, ni secret", () => {
  const handler = overviewServer.slice(overviewServer.indexOf("return buildAdminOverview"));
  assert.doesNotMatch(handler, /proof|paymentReference|key_hash|device/i);
  assert.match(overviewServer, /compteurs, des libellés et des liens internes/);
});

test("les signalements affichent le contenu et sa version, et relisent le serveur", () => {
  assert.match(reportsPage, /r\.deckVersion/);
  assert.match(reportsPage, /r\.contentId/);
  assert.match(reportsPage, /r\.location/);
  assert.match(reportsPage, /await refresh\(\)/);
  assert.match(reportsAdmin, /update content_reports/);
  assert.match(reportsAdmin, /requireAdminKey\(adminKey, "admin-reports"/);
});

test("les licences exposent la commande liée et permettent la recherche serveur", () => {
  assert.match(licencesAdmin, /purchase_reference/);
  assert.match(licencesAdmin, /purchaseReference: row\.purchase_reference/);
  assert.match(licencesAdmin, /ILIKE \$2/);
  assert.match(licencesPage, /lic\.purchaseReference/);
  assert.match(licencesPage, /admin-achats\?reference=/);
  assert.match(licencesPage, /Expire bientôt/);
  assert.doesNotMatch(licencesPage, /privateKey|PRIVATE KEY|LICENSE_SIGNING/);
});

test("les filtres des pages sont portés par l'URL", () => {
  assert.match(purchasesPage, /validateSearch/);
  assert.match(purchasesPage, /Route\.useSearch/);
  assert.match(reportsPage, /validateSearch/);
  assert.match(reportsPage, /Route\.useSearch/);
  assert.match(licencesPage, /validateSearch/);
  assert.match(licencesPage, /Route\.useSearch/);
});
