import assert from "node:assert/strict";
import test from "node:test";
import { FICHE_ANCHOR_PREFIX, buildFicheOutline, romanNumeral, splitSectionTitle } from "./fiche-outline.ts";

/**
 * Contrats du sommaire de la page de lecture (`/pathologie/$slug`) :
 * numérotation générée depuis l'index, jamais stockée ; pas de double numéro
 * quand le titre en porte déjà un ; une ancre DOM unique et stable par section.
 */

test("numération romaine générée de I à XIV", () => {
  assert.equal(romanNumeral(1), "I");
  assert.equal(romanNumeral(2), "II");
  assert.equal(romanNumeral(3), "III");
  assert.equal(romanNumeral(4), "IV");
  assert.equal(romanNumeral(5), "V");
  assert.equal(romanNumeral(9), "IX");
  assert.equal(romanNumeral(10), "X");
  assert.equal(romanNumeral(14), "XIV");
});

test("hors bornes, la numération rend le nombre plutôt qu'une chaîne vide", () => {
  assert.equal(romanNumeral(0), "0");
  assert.equal(romanNumeral(-1), "-1");
  assert.equal(romanNumeral(1.5), "1.5");
  assert.equal(romanNumeral(400), "400");
});

test("un numéro écrit en dur est reconnu, le titre en est débarrassé", () => {
  assert.deepEqual(splitSectionTitle("I. Description"), { number: "I", title: "Description" });
  assert.deepEqual(splitSectionTitle("II — Signes cliniques"), {
    number: "II",
    title: "Signes cliniques",
  });
  assert.deepEqual(splitSectionTitle("3) Prévention"), { number: "3", title: "Prévention" });
  assert.deepEqual(splitSectionTitle("4 - Conclusion"), { number: "4", title: "Conclusion" });
});

test("un titre non numéroté le reste (pas de faux positif)", () => {
  assert.deepEqual(splitSectionTitle("Traitement"), { number: null, title: "Traitement" });
  // « 3 E » (mnémotechnique) n'a pas de séparateur : ce n'est pas un numéro.
  assert.deepEqual(splitSectionTitle("3 E de l'urgence"), {
    number: null,
    title: "3 E de l'urgence",
  });
  // Séparateur non suivi d'un espace : « V.2 » n'est pas un préfixe de titre.
  assert.deepEqual(splitSectionTitle("V.2 Surveillance"), {
    number: null,
    title: "V.2 Surveillance",
  });
});

test("la numérotation vient de l'index, en I., II., III.", () => {
  const outline = buildFicheOutline([
    { id: "description", title: "Description" },
    { id: "signes", title: "Signes cliniques" },
    { id: "diagnostic", title: "Diagnostic" },
  ]);

  assert.deepEqual(
    outline.map((entry) => entry.heading),
    ["I. Description", "II. Signes cliniques", "III. Diagnostic"],
  );
  assert.deepEqual(
    outline.map((entry) => entry.number),
    ["I", "II", "III"],
  );
  assert.deepEqual(
    outline.map((entry) => entry.title),
    ["Description", "Signes cliniques", "Diagnostic"],
  );
});

test("un titre déjà numéroté n'est jamais renuméroté (pas de « I. I. »)", () => {
  const outline = buildFicheOutline([
    { id: "description", title: "I. Description" },
    { id: "signes", title: "II. Signes cliniques" },
  ]);

  assert.equal(outline[0]?.heading, "I. Description");
  assert.equal(outline[1]?.heading, "II. Signes cliniques");
  assert.equal(outline[0]?.number, null);
  assert.equal(outline[1]?.number, null);
  for (const entry of outline) {
    assert.ok(!entry.heading.startsWith("I. I."), "aucun double numéro");
    assert.ok(!entry.heading.startsWith("II. II."), "aucun double numéro");
  }
});

test("chaque section reçoit une ancre unique, préfixée et sans diacritiques", () => {
  const outline = buildFicheOutline([
    { id: "description", title: "Description" },
    { id: "Épidémiologie", title: "Épidémiologie" },
    { id: "signes cliniques !", title: "Signes cliniques" },
    { id: "description", title: "Doublon" },
    { id: "", title: "Sans identifiant" },
  ]);

  assert.deepEqual(
    outline.map((entry) => entry.anchor),
    [
      `${FICHE_ANCHOR_PREFIX}description`,
      `${FICHE_ANCHOR_PREFIX}epidemiologie`,
      `${FICHE_ANCHOR_PREFIX}signes-cliniques`,
      `${FICHE_ANCHOR_PREFIX}description-2`,
      `${FICHE_ANCHOR_PREFIX}section`,
    ],
  );
  assert.equal(new Set(outline.map((entry) => entry.anchor)).size, outline.length);
});

test("le rang, l'identifiant d'origine et le chapeau sont transmis", () => {
  const outline = buildFicheOutline([
    { id: "traitement", title: "Traitement", summary: "Mesures de soutien d'abord." },
    { id: "prevention", title: "Prévention" },
  ]);

  assert.equal(outline[0]?.index, 0);
  assert.equal(outline[0]?.id, "traitement");
  assert.equal(outline[0]?.summary, "Mesures de soutien d'abord.");
  assert.equal(outline[1]?.index, 1);
  assert.equal(outline[1]?.summary, undefined);
});

test("une fiche sans section produit un sommaire vide", () => {
  assert.deepEqual(buildFicheOutline([]), []);
});
