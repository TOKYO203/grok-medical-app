// Reprise d'une démarche — contrat des fonctions pures (parse / serialize).
import assert from "node:assert/strict";
import test from "node:test";

import {
  DEMARCHE_PROGRESS_PREFIX,
  demarcheProgressKey,
  parseDemarcheProgress,
  serializeDemarcheProgress,
} from "./progress.ts";

test("la clé de reprise est une clé par démarche, préfixée", () => {
  assert.equal(demarcheProgressKey("DX-FIEVRE-001"), "optimus.demarche.DX-FIEVRE-001");
  assert.equal(
    demarcheProgressKey("DX-FIEVRE-001"),
    `${DEMARCHE_PROGRESS_PREFIX}DX-FIEVRE-001`,
  );
  assert.notEqual(demarcheProgressKey("a"), demarcheProgressKey("b"));
});

test("une progression en cours est restaurée", () => {
  const raw = serializeDemarcheProgress({ step: 2, correct: 2 });
  assert.deepEqual(parseDemarcheProgress(raw, 8), { step: 2, correct: 2 });
});

test("sans valeur, illisible ou d'une autre forme : rien à reprendre", () => {
  assert.equal(parseDemarcheProgress(null, 8), null);
  assert.equal(parseDemarcheProgress("", 8), null);
  assert.equal(parseDemarcheProgress("pas du json", 8), null);
  assert.equal(parseDemarcheProgress("[]", 8), null);
  assert.equal(parseDemarcheProgress("null", 8), null);
  assert.equal(parseDemarcheProgress(JSON.stringify({ step: "2" }), 8), null);
  assert.equal(parseDemarcheProgress(JSON.stringify({}), 8), null);
});

test("l'étape 0 n'est pas une reprise : la démarche repart de l'étape 1", () => {
  assert.equal(parseDemarcheProgress(JSON.stringify({ step: 0, correct: 0 }), 8), null);
});

test("une démarche terminée n'est jamais reprise", () => {
  assert.equal(parseDemarcheProgress(JSON.stringify({ step: 8, correct: 6 }), 8), null);
  // Total inconnu ou vide : rien de repris non plus.
  assert.equal(parseDemarcheProgress(JSON.stringify({ step: 1, correct: 1 }), 0), null);
});

test("un total incohérent ne produit pas de reprise hors bornes", () => {
  // Étape écrite pour une version plus longue de la démarche : bornée.
  assert.equal(parseDemarcheProgress(JSON.stringify({ step: 12, correct: 9 }), 8), null);
  // Score supérieur au nombre de décisions : borné à l'étape atteinte.
  assert.deepEqual(parseDemarcheProgress(JSON.stringify({ step: 3, correct: 99 }), 8), {
    step: 3,
    correct: 3,
  });
  // Score absent ou négatif : ramené à 0.
  assert.deepEqual(parseDemarcheProgress(JSON.stringify({ step: 2 }), 8), {
    step: 2,
    correct: 0,
  });
  assert.deepEqual(parseDemarcheProgress(JSON.stringify({ step: 2, correct: -4 }), 8), {
    step: 2,
    correct: 0,
  });
  // Valeurs décimales : tronquées à l'entier inférieur.
  assert.deepEqual(parseDemarcheProgress(JSON.stringify({ step: 1.9, correct: 1.2 }), 8), {
    step: 1,
    correct: 1,
  });
});
