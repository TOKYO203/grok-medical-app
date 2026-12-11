import assert from "node:assert/strict";
import test from "node:test";
import { readingProgressPercent, type ReadingMetrics } from "./fiche-progress.ts";

/**
 * La barre de progression de lecture ne doit jamais mentir : 0 % en haut de la
 * fiche, 100 % au bas de l'article, et aucune valeur hors bornes quand le
 * document est plus court que la fenêtre ou pendant une mesure transitoire.
 */

function metrics(patch: Partial<ReadingMetrics> = {}): ReadingMetrics {
  return {
    articleTop: 300,
    articleHeight: 4800,
    viewportHeight: 800,
    ...patch,
  };
}

test("le haut de l'article vaut 0 %", () => {
  assert.equal(readingProgressPercent(metrics()), 0);
  // Article encore entièrement sous la ligne de flottaison.
  assert.equal(readingProgressPercent(metrics({ articleTop: 1200 })), 0);
});

test("le milieu de la zone défilable vaut 50 %", () => {
  // Zone défilable = 4800 − 800 = 4000 px : à mi-course, le haut de l'article
  // est 2000 px au-dessus de la fenêtre.
  assert.equal(readingProgressPercent(metrics({ articleTop: -2000 })), 50);
});

test("atteindre le bas de l'article vaut exactement 100 %", () => {
  // articleTop = viewportHeight − articleHeight quand le bas touche le bas.
  assert.equal(readingProgressPercent(metrics({ articleTop: 800 - 4800 })), 100);
  // Au-delà (rebond, contenu ajouté) : plafonné.
  assert.equal(readingProgressPercent(metrics({ articleTop: -9000 })), 100);
});

test("un article plus court que la fenêtre est lu dès qu'il est visible", () => {
  assert.equal(
    readingProgressPercent({ articleTop: 100, articleHeight: 400, viewportHeight: 800 }),
    100,
  );
  // Encore sous la ligne de flottaison : rien de lu.
  assert.equal(
    readingProgressPercent({ articleTop: 1200, articleHeight: 400, viewportHeight: 800 }),
    0,
  );
});

test("les mesures transitoires ou invalides ne produisent jamais NaN", () => {
  for (const patch of [
    { viewportHeight: 0 },
    { articleHeight: 0 },
    { articleTop: Number.NaN },
    { articleTop: Number.POSITIVE_INFINITY },
    { viewportHeight: Number.NaN },
  ]) {
    const percent = readingProgressPercent(metrics(patch));
    assert.equal(Number.isInteger(percent), true);
    assert.ok(percent >= 0 && percent <= 100);
  }
});

test("la progression est monotone quand l'article remonte", () => {
  let previous = -1;
  for (let articleTop = 1200; articleTop >= -4000; articleTop -= 200) {
    const percent = readingProgressPercent(metrics({ articleTop }));
    assert.ok(percent >= previous, `régression à articleTop=${articleTop}`);
    previous = percent;
  }
  assert.equal(previous, 100);
});
