// Fichier de DIAGNOSTIC TEMPORAIRE (mission optimus-finalisation).
// Aucune assertion métier ici : on importe au niveau MODULE les suites de
// politique produit vivant sous scripts/. Les imports doivent être au niveau
// module (top-level await) et non dans un callback test(), sinon les test()
// importés deviennent des sous-tests du wrapper et sont annulés dès que son
// callback se résout (« test did not finish before its parent »).
import assert from "node:assert/strict";
import test from "node:test";

const FILES = [
  "../scripts/ui-polish.test.mjs",
  "../scripts/business-model.test.mjs",
  "../scripts/experience-feedback.test.mjs",
  "../scripts/single-identity.test.mjs",
  "../scripts/purchase-security.test.mjs",
  "../scripts/cloud-auth-gate.test.mjs",
  "../scripts/content-licence-bridge.test.mjs",
];

const importErrors = [];
for (const file of FILES) {
  try {
    await import(file);
  } catch (error) {
    importErrors.push({ file, message: error?.stack ?? String(error) });
  }
}

test("diagnostic: les suites scripts/ s'importent sans erreur", () => {
  assert.deepEqual(importErrors, []);
});
