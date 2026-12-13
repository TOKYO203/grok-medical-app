/**
 * Contrat de variation des couvertures (Lot 17).
 *
 * Ce que ces tests protègent :
 *  - la variation est un HASH du seed : deux rendus du même contenu (SSR puis
 *    hydratation) donnent la même couverture, sans `Math.random` ni horloge ;
 *  - la variation reste DISCÈTE : décalage ≤ 1,5 px, opacité de fond ≥ 0,9 ;
 *  - trois cartes voisines ne retombent pas sur le même motif.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {
  contentTypeToVariant,
  coverTransform,
  coverVariant,
  hashCoverSeed,
  isSpecialtyVariant,
  resolveCoverVariant,
  SPECIALTY_VARIANTS,
  specialtyToVariant,
  type SpecialtyCoverVariant,
} from "./specialty-variant.ts";

const OFFSETS = new Set([-1.5, 0, 1.5]);

function variantKey(variant: SpecialtyCoverVariant): string {
  return [variant.motif, variant.mirrored, variant.offsetX, variant.offsetY, variant.backdropOpacity]
    .join("|");
}

test("le hash est déterministe et sans état (base FNV-1a sur un seed vide)", () => {
  assert.equal(hashCoverSeed(""), 0x811c9dc5);
  assert.equal(hashCoverSeed(null), hashCoverSeed(""));
  assert.equal(hashCoverSeed(undefined), hashCoverSeed(""));
  // Un seed numérique est normalisé via String : même couverture pour 42 et "42".
  assert.equal(hashCoverSeed(42), hashCoverSeed("42"));
});

test("même seed → même variante, à l'identique et répétable", () => {
  const seed = "deck:cardio-sca-l2";
  const first = coverVariant(seed);
  for (let i = 0; i < 50; i += 1) {
    assert.deepEqual(coverVariant(seed), first);
  }
  // Aucune dépendance à l'ordre des appels : un autre seed entre les deux ne
  // change pas le résultat.
  coverVariant("deck:pneumo-bpco-l1");
  assert.deepEqual(coverVariant(seed), first);
});

test("le miroir est une variation 50/50 stable, pas un tirage au sort", () => {
  const seeds = Array.from({ length: 64 }, (_, index) => `deck:contenu-${index}`);
  const mirrored = seeds.filter((seed) => coverVariant(seed).mirrored).length;
  assert.ok(mirrored > 0 && mirrored < seeds.length, `miroir : ${mirrored}/64`);
  // Tolérance large : on vérifie l'équilibre, pas une valeur exacte figée.
  assert.ok(mirrored >= 16 && mirrored <= 48, `miroir déséquilibré : ${mirrored}/64`);
});

test("les quatre motifs existent et le décalage reste borné à 1,5 px", () => {
  const seeds = Array.from({ length: 64 }, (_, index) => `case:urgences-${index}`);
  const motifs = new Set<number>();
  const opacities = new Set<number>();

  for (const seed of seeds) {
    const variant = coverVariant(seed);
    motifs.add(variant.motif);
    opacities.add(variant.backdropOpacity);
    assert.ok(variant.motif >= 0 && variant.motif <= 3);
    assert.ok(OFFSETS.has(variant.offsetX), `offsetX hors bornes : ${variant.offsetX}`);
    assert.ok(OFFSETS.has(variant.offsetY), `offsetY hors bornes : ${variant.offsetY}`);
    assert.ok(
      variant.backdropOpacity === 1 || variant.backdropOpacity === 0.9,
      `opacité hors fourchette : ${variant.backdropOpacity}`,
    );
  }

  assert.equal(motifs.size, 4, "les quatre motifs doivent être atteignables");
  // Les deux opacités (0,9 et 1) sont utilisées : la variation ne se réduit pas
  // au seul motif.
  assert.deepEqual([...opacities].sort(), [0.9, 1]);
});

test("trois cartes voisines ne se ressemblent pas", () => {
  // Ids contigus tels qu'ils apparaissent dans un rail de contenus.
  const neighbours = ["deck:cardio-sca-l2", "deck:cardio-sca-l3", "deck:cardio-sca-l4"];
  const variants = neighbours.map((seed) => coverVariant(seed));
  assert.ok(
    new Set(variants.map((variant) => variant.motif)).size >= 2,
    "les motifs voisins doivent différer",
  );
  assert.ok(new Set(variants.map(variantKey)).size >= 2, "les couvertures voisines doivent différer");
});

test("transform CSS : translation bornée + miroir optionnel", () => {
  const plain = coverTransform({
    motif: 0,
    mirrored: false,
    offsetX: 0,
    offsetY: 0,
    backdropOpacity: 1,
  });
  assert.equal(plain, "translate(0px, 0px)");

  const mirrored = coverTransform({
    motif: 2,
    mirrored: true,
    offsetX: 1.5,
    offsetY: -1.5,
    backdropOpacity: 0.9,
  });
  assert.equal(mirrored, "translate(1.5px, -1.5px) scaleX(-1)");
});

/* ─────────── Banque d'illustrations (15 variantes) ─────────── */

test("la banque expose exactement les quinze variantes, sans doublon", () => {
  assert.equal(SPECIALTY_VARIANTS.length, 15);
  assert.equal(new Set(SPECIALTY_VARIANTS).size, 15);
  for (const variant of SPECIALTY_VARIANTS) {
    assert.ok(isSpecialtyVariant(variant), `variante non reconnue : ${variant}`);
  }
  // Les quatre natures de contenu et la fiche générique sont bien de la banque.
  for (const variant of ["lecture", "cas", "demarche", "outil", "generique"] as const) {
    assert.ok(SPECIALTY_VARIANTS.includes(variant), `variante absente : ${variant}`);
  }
  assert.equal(isSpecialtyVariant("inconnue"), false);
  assert.equal(isSpecialtyVariant(null), false);
});

test("chaque spécialité du catalogue tombe sur son illustration", () => {
  const cases: Array<[string, string]> = [
    ["Cardiologie", "cardio"],
    ["Pneumologie", "pneumo"],
    ["Infectiologie", "infectio"],
    ["Gynécologie-Obstétrique", "gyn-obs"],
    ["Gynécologie / Obstétrique", "gyn-obs"],
    ["Pédiatrie", "pediatrie"],
    ["Chirurgie pédiatrique", "pediatrie"],
    ["Neurologie", "neuro"],
    ["Neurochirurgie", "neuro"],
    ["Néphrologie", "nephro"],
    ["Hépato-Gastro-Entérologie", "digestif"],
    ["Gastro-entérologie", "digestif"],
    ["Chirurgie viscérale", "digestif"],
    ["Urologie", "uro"],
    ["Santé publique", "sante-publique"],
    ["Épidémiologie", "sante-publique"],
  ];
  for (const [label, expected] of cases) {
    assert.equal(specialtyToVariant(label), expected, `${label} → ${expected}`);
  }
});

test("spécialité composite : le premier segment reconnu décide", () => {
  assert.equal(specialtyToVariant("Néphrologie / Urologie"), "nephro");
  assert.equal(specialtyToVariant("Pneumologie / Cardiologie"), "pneumo");
  assert.equal(specialtyToVariant("Infectiologie / Pneumologie"), "infectio");
  assert.equal(specialtyToVariant("Neurologie / Urgences"), "neuro");
  assert.equal(specialtyToVariant("Infectiologie / Urgences pédiatriques"), "infectio");
  // Aucun segment reconnu : fiche générique, jamais une spécialité inventée.
  assert.equal(specialtyToVariant("Endocrinologie / Diabétologie"), "generique");
});

test("appariement insensible à la casse, aux accents et aux valeurs vides", () => {
  assert.equal(specialtyToVariant("CARDIOLOGIE"), "cardio");
  assert.equal(specialtyToVariant("pédiatrie"), "pediatrie");
  assert.equal(specialtyToVariant("  Néphrologie  "), "nephro");
  assert.equal(specialtyToVariant(""), "generique");
  assert.equal(specialtyToVariant(null), "generique");
  assert.equal(specialtyToVariant(undefined), "generique");
  // Spécialités connues du catalogue mais hors banque : fiche générique.
  for (const label of ["Dermatologie", "Hématologie", "ORL", "Psychiatrie", "Urgences", "Clinique"]) {
    assert.equal(specialtyToVariant(label), "generique", label);
  }
});

test("nature de contenu : module → lecture, cas → cas, démarche → démarche, outil → outil", () => {
  assert.equal(contentTypeToVariant("deck"), "lecture");
  assert.equal(contentTypeToVariant("module"), "lecture");
  assert.equal(contentTypeToVariant("case"), "cas");
  assert.equal(contentTypeToVariant("cas"), "cas");
  assert.equal(contentTypeToVariant("diagnostic"), "demarche");
  assert.equal(contentTypeToVariant("demarche"), "demarche");
  assert.equal(contentTypeToVariant("démarche"), "demarche");
  assert.equal(contentTypeToVariant("tool"), "outil");
  assert.equal(contentTypeToVariant("outil"), "outil");
  // Inconnu / vide : fiche générique.
  assert.equal(contentTypeToVariant("autre"), "generique");
  assert.equal(contentTypeToVariant(""), "generique");
  assert.equal(contentTypeToVariant(null), "generique");
  assert.equal(contentTypeToVariant(undefined), "generique");
});

test("résolution carte : spécialité d'abord, nature en repli", () => {
  // Spécialité illustrée : elle gagne, quelle que soit la nature.
  assert.equal(resolveCoverVariant("Cardiologie", "tool"), "cardio");
  assert.equal(resolveCoverVariant("Pédiatrie", "deck"), "pediatrie");
  // Spécialité générique (ou « Outils ») : la nature prend le relais.
  assert.equal(resolveCoverVariant("Outils", "tool"), "outil");
  assert.equal(resolveCoverVariant("Dermatologie", "case"), "cas");
  assert.equal(resolveCoverVariant("Importé", "deck"), "lecture");
  assert.equal(resolveCoverVariant("Dermatologie", "diagnostic"), "demarche");
  // Ni spécialité ni nature exploitables : fiche générique.
  assert.equal(resolveCoverVariant("", ""), "generique");
  assert.equal(resolveCoverVariant(null, null), "generique");
});
