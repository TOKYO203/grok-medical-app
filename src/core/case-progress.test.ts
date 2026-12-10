// L2-2 — le score d'un dossier ne peut pas dépasser le nombre de décisions.
import assert from "node:assert/strict";
import test from "node:test";
import { caseProgressCounts } from "./case-progress.ts";

test("des compteurs sains passent inchangés", () => {
  assert.deepEqual(caseProgressCounts({ asked: 2, correct: 1, qCount: 3 }), {
    asked: 2,
    correct: 1,
    total: 3,
  });
});

test("un compteur hérité double-compté est borné par le nombre de décisions", () => {
  // Cas réel L2-2 : rechargement sur une question déjà répondue avant que
  // `picked` ne soit persisté → asked/correct incrémentés une seconde fois.
  assert.deepEqual(caseProgressCounts({ asked: 4, correct: 2, qCount: 3 }), {
    asked: 3,
    correct: 2,
    total: 3,
  });
});

test("le nombre de bonnes réponses ne dépasse jamais le nombre de réponses", () => {
  assert.deepEqual(caseProgressCounts({ asked: 1, correct: 2, qCount: 3 }), {
    asked: 1,
    correct: 1,
    total: 3,
  });
});

test("les valeurs négatives ou non finies retombent à zéro", () => {
  assert.deepEqual(caseProgressCounts({ asked: -2, correct: Number.NaN, qCount: 3 }), {
    asked: 0,
    correct: 0,
    total: 3,
  });
});

test("un dossier sans décision ne produit jamais de score négatif", () => {
  assert.deepEqual(caseProgressCounts({ asked: 0, correct: 0, qCount: 0 }), {
    asked: 0,
    correct: 0,
    total: 0,
  });
});

test("les valeurs décimales sont tronquées, jamais arrondies au-dessus", () => {
  assert.deepEqual(caseProgressCounts({ asked: 2.9, correct: 1.9, qCount: 2 }), {
    asked: 2,
    correct: 1,
    total: 2,
  });
});
