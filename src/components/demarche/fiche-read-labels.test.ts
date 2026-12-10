import assert from "node:assert/strict";
import test from "node:test";
import type { Locale } from "../../i18n/core.ts";
import { readingLabel, revisionText, type FicheReadingLabel } from "./fiche-read-labels.ts";

/**
 * Les libellés de la page de lecture vivent hors du catalogue partagé : ce test
 * verrouille la parité des quatre langues et la typographie de la ligne
 * « Révision » (aucun libellé ne doit sortir vide ou `undefined` à l'écran).
 */

const LOCALES: Locale[] = ["fr", "en", "es", "pt"];

const KEYS: FicheReadingLabel[] = [
  "toc",
  "disclaimer",
  "dosagePolicy",
  "localAdaptations",
  "adaptationSource",
  "expandSection",
  "collapseSection",
  "metadataAria",
  "keywordsAria",
  "readingProgress",
];

test("chaque langue fournit tous les libellés de la page de lecture", () => {
  for (const locale of LOCALES) {
    for (const key of KEYS) {
      const label = readingLabel(locale, key);
      assert.equal(typeof label, "string", `${locale}.${key} doit être une chaîne`);
      assert.ok(label.trim().length > 0, `${locale}.${key} ne doit pas être vide`);
    }
  }
});

test("le sommaire et les champs de traçabilité sont traduits dans les quatre langues", () => {
  assert.equal(readingLabel("fr", "toc"), "Sommaire");
  assert.equal(readingLabel("en", "toc"), "Contents");
  assert.equal(readingLabel("es", "toc"), "Índice");
  assert.equal(readingLabel("pt", "toc"), "Índice");
  assert.equal(readingLabel("fr", "localAdaptations"), "Adaptations locales");
  assert.equal(readingLabel("en", "localAdaptations"), "Local adaptations");
  assert.equal(readingLabel("fr", "dosagePolicy"), "Posologies");
  assert.equal(readingLabel("pt", "dosagePolicy"), "Posologias");
});

test("la ligne de révision suit la typographie de chaque langue", () => {
  assert.equal(revisionText("fr", "1 déc. 2026"), "Révision : 1 déc. 2026");
  assert.equal(revisionText("en", "1 Dec 2026"), "Updated: 1 Dec 2026");
  assert.equal(revisionText("es", "1 dic 2026"), "Revisión: 1 dic 2026");
  assert.equal(revisionText("pt", "1 dez 2026"), "Revisão: 1 dez 2026");
});

test("les libellés d'accordéon restent explicites et distincts", () => {
  for (const locale of LOCALES) {
    const expand = readingLabel(locale, "expandSection");
    const collapse = readingLabel(locale, "collapseSection");
    assert.notEqual(expand, collapse, `${locale} : ouvrir et fermer doivent différer`);
  }
});
