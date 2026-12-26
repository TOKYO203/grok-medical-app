import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  SPECIALTY_VARIANTS,
  SPECIALTY_VARIANT_LABELS,
  resolveSpecialtyVariant,
  type SpecialtyVariant,
} from "./specialty-variant.ts";

/**
 * Garde-fou de la planche `/nosographie`.
 *
 * La page remplaçait 21 photos JPG (plus deux images Wikimedia) par des planches
 * SVG. Ces tests verrouillent la **couverture** : aucune spécialité du
 * référentiel ne doit retomber sur le repli `generique`, sinon une carte
 * afficherait un stéthoscope générique au milieu d'une planche homogène.
 */

type RawProgramme = {
  sections: { id: string; items: { id: string; specialty: string }[] }[];
};

const programme: RawProgramme = JSON.parse(
  readFileSync(
    new URL("../../content/data/programmes/madagascar-2025.json", import.meta.url),
    "utf8",
  ),
);

const catalogueSpecialties = [
  ...new Set(programme.sections.flatMap((section) => section.items.map((item) => item.specialty))),
].sort((a, b) => a.localeCompare(b, "fr"));

/** Mapping éditorial attendu, libellé du référentiel → variante. */
const EXPECTED: Record<string, SpecialtyVariant> = {
  Cardiologie: "cardio",
  Hématologie: "hemato",
  Infectiologie: "infectio",
  Pneumologie: "pneumo",
  Néphrologie: "nephro",
  Urologie: "urologie",
  Endocrinologie: "endocrino",
  Métabolisme: "metabolisme",
  Dermatologie: "dermato",
  Pédiatrie: "pediatrie",
  "Gynécologie-Obstétrique": "gyn-obs",
  Psychiatrie: "psychiatrie",
  ORL: "orl",
  Rhumatologie: "rhumato",
  "Médecine physique": "rhumato",
  Orthopédie: "ortho",
  "Orthopédie pédiatrique": "ortho",
  "Gastro-entérologie": "gastro",
  Urgences: "urgences",
  Réanimation: "reanimation",
  Ophtalmologie: "ophtalmo",
  Stomatologie: "stomato",
  "Chirurgie pédiatrique": "chirurgie",
  "Chirurgie thoracique": "chirurgie",
  "Chirurgie plastique": "chirurgie",
  "Chirurgie viscérale": "chirurgie",
  "Chirurgie vasculaire": "chirurgie",
  "Chirurgie de la main": "chirurgie",
  Neurochirurgie: "neuro",
  Neurologie: "neuro",
};

test("les 22 variantes dédiées sont uniques et distinctes du repli", () => {
  assert.equal(SPECIALTY_VARIANTS.length, 22);
  assert.equal(new Set(SPECIALTY_VARIANTS).size, 22);
  assert.equal((SPECIALTY_VARIANTS as readonly string[]).includes("generique"), false);
});

test("chaque variante a un libellé accessible en français", () => {
  for (const variant of [...SPECIALTY_VARIANTS, "generique" as const]) {
    const label = SPECIALTY_VARIANT_LABELS[variant];
    assert.equal(typeof label, "string");
    assert.ok(label.length > 3, `libellé manquant pour ${variant}`);
  }
});

test("le mapping éditorial attendu est respecté", () => {
  for (const [specialty, variant] of Object.entries(EXPECTED)) {
    assert.equal(resolveSpecialtyVariant(specialty), variant, specialty);
  }
});

test("aucune spécialité du référentiel ne tombe sur le repli générique", () => {
  const fallbacks = catalogueSpecialties.filter(
    (specialty) => resolveSpecialtyVariant(specialty) === "generique",
  );
  assert.deepEqual(fallbacks, []);
});

test("chaque spécialité du référentiel est couverte par le mapping attendu", () => {
  const unmapped = catalogueSpecialties.filter((specialty) => !(specialty in EXPECTED));
  assert.deepEqual(unmapped, []);
  assert.equal(Object.keys(EXPECTED).length, catalogueSpecialties.length);
});

test("un libellé inconnu ou vide tombe sur le repli générique", () => {
  assert.equal(resolveSpecialtyVariant("Astrologie"), "generique");
  assert.equal(resolveSpecialtyVariant(""), "generique");
  assert.equal(resolveSpecialtyVariant("   "), "generique");
  assert.equal(resolveSpecialtyVariant(undefined), "generique");
  assert.equal(resolveSpecialtyVariant(null), "generique");
});

test("la résolution ignore la casse, les accents et les espaces parasites", () => {
  assert.equal(resolveSpecialtyVariant("CARDIOLOGIE"), "cardio");
  assert.equal(resolveSpecialtyVariant("  cardiologie  "), "cardio");
  assert.equal(resolveSpecialtyVariant("NEPHROLOGIE"), "nephro");
  assert.equal(resolveSpecialtyVariant("UROLOGIE"), "urologie");
  assert.notEqual(resolveSpecialtyVariant("Urologie"), resolveSpecialtyVariant("Néphrologie"));
  assert.equal(resolveSpecialtyVariant("Pédiatrie"), "pediatrie");
  assert.equal(resolveSpecialtyVariant("pediatrie"), "pediatrie");
  assert.equal(resolveSpecialtyVariant("MÉTABOLISME"), "metabolisme");
  assert.equal(resolveSpecialtyVariant("Gynecologie-Obstetrique"), "gyn-obs");
});

test("les libellés chirurgicaux restent chirurgicaux malgré les mots-clés voisins", () => {
  // `neuro` est testé avant `chirurg` : la neurochirurgie montre l'encéphale.
  assert.equal(resolveSpecialtyVariant("Neurochirurgie"), "neuro");
  // `chirurg` et `orthop` sont testés avant `pediat` : le geste et l'os priment.
  assert.equal(resolveSpecialtyVariant("Chirurgie pédiatrique"), "chirurgie");
  assert.equal(resolveSpecialtyVariant("Orthopédie pédiatrique"), "ortho");
});
