import assert from "node:assert/strict";
import test from "node:test";
import {
  SPECIALTY_VARIANTS,
  SPECIALTY_VARIANT_LABEL,
  contentTypeToVariant,
  specialtyToVariant,
} from "./specialty-variant.ts";

/**
 * Verrou de la banque d'illustrations (Lot 17).
 *
 * Le test ne rend pas de SVG : il vérifie la seule partie qui peut régresser
 * silencieusement — la CORRESPONDANCE spécialité → variante. Une illustration
 * manquante ne casse jamais une carte (repli `generique`), mais une variante
 * mal choisie prive la spécialité de son dessin, sans erreur visible.
 */

test("les spécialités nommées par la banque tombent sur la bonne variante", () => {
  assert.equal(specialtyToVariant("Cardiologie"), "cardio");
  assert.equal(specialtyToVariant("Pneumologie"), "pneumo");
  assert.equal(specialtyToVariant("Infectiologie"), "infectio");
  assert.equal(specialtyToVariant("Parasitologie"), "infectio");
  assert.equal(specialtyToVariant("Gynécologie"), "gyn-obs");
  assert.equal(specialtyToVariant("Obstétrique"), "gyn-obs");
  assert.equal(specialtyToVariant("Pédiatrie"), "pediatrie");
  assert.equal(specialtyToVariant("Neurologie"), "neuro");
  assert.equal(specialtyToVariant("Néphrologie"), "nephro");
  assert.equal(specialtyToVariant("Hépato-gastro-entérologie"), "digestif");
  assert.equal(specialtyToVariant("Gastroentérologie"), "digestif");
  assert.equal(specialtyToVariant("Urologie"), "uro");
  assert.equal(specialtyToVariant("Santé publique"), "sante-publique");
});

test("la correspondance ignore la casse et les accents", () => {
  for (const label of ["CARDIOLOGIE", "cardiologie", "CardioLogie", "  Cardiologie  "]) {
    assert.equal(specialtyToVariant(label), "cardio", label);
  }
  assert.equal(specialtyToVariant("PEDIATRIE"), "pediatrie");
  assert.equal(specialtyToVariant("pediatrie"), "pediatrie");
  assert.equal(specialtyToVariant("NEPHROLOGIE"), "nephro");
  assert.equal(specialtyToVariant("santé publique"), "sante-publique");
  assert.equal(specialtyToVariant("SANTE-PUBLIQUE"), "sante-publique");
});

test("les libellés composites du catalogue sont reconnus", () => {
  assert.equal(specialtyToVariant("Urgences / Cardiologie"), "cardio");
  assert.equal(specialtyToVariant("Infectiologie / Urgences"), "infectio");
  assert.equal(specialtyToVariant("Dermatologie · Infectiologie"), "infectio");
  assert.equal(specialtyToVariant("Gynécologie · Obstétrique"), "gyn-obs");
});

test("l'urologie n'est jamais captée par neurologie ni néphrologie", () => {
  assert.equal(specialtyToVariant("Urologie"), "uro");
  assert.equal(specialtyToVariant("Neurologie"), "neuro");
  assert.equal(specialtyToVariant("Néphrologie"), "nephro");
});

test("toute valeur inconnue, vide ou absente retombe sur generique", () => {
  const fallbacks = [
    undefined,
    "",
    "   ",
    "Outils",
    "Thérapeutique",
    "Dermatologie",
    "Rhumatologie",
    "Médecine générale",
    "constructor",
    "toString",
    "__proto__",
  ] as const;

  for (const value of fallbacks) {
    assert.equal(specialtyToVariant(value), "generique", String(value));
  }
});

test("chaque variante porte un libellé court, non vide et unique", () => {
  const labels = SPECIALTY_VARIANTS.map((variant) => SPECIALTY_VARIANT_LABEL[variant]);
  assert.equal(labels.length, 15);
  assert.equal(new Set(labels).size, labels.length, "libellés dupliqués");
  for (const variant of SPECIALTY_VARIANTS) {
    const label = SPECIALTY_VARIANT_LABEL[variant];
    assert.equal(typeof label, "string", variant);
    assert.ok(label.trim().length > 0, `${variant} doit porter un libellé`);
  }
  // Le `<title>` accessible est composé en « Illustration — <libellé> ».
  assert.equal(SPECIALTY_VARIANT_LABEL.cardio, "Cardiologie");
});

/**
 * LOT 17 — correctif du contrôle visuel de `/bibliotheque` : les trois cartes
 * « Outils » partageaient l'illustration neutre (croix + lignes). Le type de
 * contenu doit désormais porter son propre motif.
 */

test("contentTypeToVariant distingue les quatre motifs de contenu", () => {
  assert.equal(contentTypeToVariant("module"), "lecture");
  assert.equal(contentTypeToVariant("cas"), "cas");
  assert.equal(contentTypeToVariant("cas-clinique"), "cas");
  assert.equal(contentTypeToVariant("demarche"), "demarche");
  assert.equal(contentTypeToVariant("outil"), "outil");
  assert.equal(contentTypeToVariant("outils"), "outil");
});

test("contentTypeToVariant accepte les `kind` internes de ContentItem", () => {
  // `ContentItem` n'a pas de champ `type` : la carte passe `item.kind`.
  assert.equal(contentTypeToVariant("deck"), "lecture");
  assert.equal(contentTypeToVariant("case"), "cas");
  assert.equal(contentTypeToVariant("diagnostic"), "demarche");
  assert.equal(contentTypeToVariant("tool"), "outil");
});

test("contentTypeToVariant ignore la casse et les accents", () => {
  for (const label of ["MODULE", "Module", "  module  "]) {
    assert.equal(contentTypeToVariant(label), "lecture", label);
  }
  assert.equal(contentTypeToVariant("CAS-CLINIQUE"), "cas");
  assert.equal(contentTypeToVariant("DÉMARCHE"), "demarche");
  assert.equal(contentTypeToVariant("Demarche"), "demarche");
  assert.equal(contentTypeToVariant("OUTILS"), "outil");
  assert.equal(contentTypeToVariant("Outil clinique"), "outil");
});

test("contentTypeToVariant retombe sur generique pour tout inconnu", () => {
  const fallbacks = [undefined, "", "   ", "quiz", "video", "constructor", "__proto__"] as const;
  for (const value of fallbacks) {
    assert.equal(contentTypeToVariant(value), "generique", String(value));
  }
});

test("les cartes sans spécialité reconnue ne partagent plus le même dessin", () => {
  // Les trois cartes « Outils » de la Bibliothèque : la pseudo-spécialité
  // « Outils » n'est pas reconnue (repli generique) et c'est le type qui décide.
  const variants = ["tool", "case", "deck", "diagnostic"].map((kind) =>
    specialtyToVariant("Outils") !== "generique"
      ? specialtyToVariant("Outils")
      : contentTypeToVariant(kind),
  );
  assert.deepEqual(variants, ["outil", "cas", "lecture", "demarche"]);
  assert.equal(new Set(variants).size, variants.length, "variantes dupliquées");
  // Et aucun de ces motifs n'est le repli neutre qu'on cherchait à éviter.
  assert.ok(!variants.includes("generique"));
});
