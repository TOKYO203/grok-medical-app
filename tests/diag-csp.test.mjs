// Fichier de DIAGNOSTIC (mission optimus-finalisation).
// Aucune assertion métier ici : on importe au niveau MODULE le garde-fou CSP
// vivant sous scripts/. L'import doit être au niveau module (top-level await) et
// non dans un callback test(), sinon les test() importés deviennent des
// sous-tests du wrapper et sont annulés dès que son callback se résout
// (« test did not finish before its parent »).
//
// Ce diagnostic couvre `scripts/csp-inline-sources.test.mjs` : un seul script
// inline (le boot de thème, dans src/routes/__root.tsx), aucun
// `dangerouslySetInnerHTML` ailleurs, et la cohérence script-src entre le
// middleware et public/_headers.
import assert from "node:assert/strict";
import test from "node:test";

const FILES = ["../scripts/csp-inline-sources.test.mjs"];

const importErrors = [];
for (const file of FILES) {
  try {
    await import(file);
  } catch (error) {
    importErrors.push({ file, message: error?.stack ?? String(error) });
  }
}

test("diagnostic: la suite scripts/csp-inline-sources.test.mjs s'importe sans erreur", () => {
  assert.deepEqual(importErrors, []);
});
