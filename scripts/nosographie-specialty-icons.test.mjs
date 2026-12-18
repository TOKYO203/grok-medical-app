import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const route = readFileSync("src/routes/nosographie.tsx", "utf8");
const programme = JSON.parse(
  readFileSync("src/content/data/programmes/madagascar-2025.json", "utf8"),
);
const mappingBlock = route.match(
  /const SPECIALTY_GLYPHS: Record<string, LucideIcon> = \{([\s\S]*?)\n\};/,
)?.[1];
assert.ok(mappingBlock, "la table des pictogrammes doit être déclarée");

const mappings = Object.fromEntries(
  [...mappingBlock.matchAll(/^\s*"?(.*?)"?\s*:\s*(\w+),$/gm)].map(
    ([, specialty, icon]) => [specialty, icon],
  ),
);
const normalize = (value) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().trim().replace(/[’']/g, "-").replace(/[\s_]+/g, "-");
const programmeSpecialties = [
  ...new Set(programme.sections.flatMap((section) =>
    (section.items ?? []).map((item) => item.specialty).filter(Boolean),
  )),
];

test("chaque spécialité du programme Madagascar 2025 possède un pictogramme", () => {
  const missing = programmeSpecialties
    .map(normalize)
    .filter((specialty) => !mappings[specialty]);
  assert.deepEqual(missing, []);
});

test("les 30 spécialités disposent de pictogrammes distincts", () => {
  const entries = Object.entries(mappings);
  assert.equal(entries.length, 30, "le référentiel contient 30 spécialités");
  const iconNames = entries.map(([, icon]) => icon);
  assert.equal(new Set(iconNames).size, iconNames.length,
    "deux spécialités ne doivent pas partager le même pictogramme");
});

test("neurologie et psychiatrie sont visuellement différenciées", () => {
  assert.equal(mappings.neurologie, "Network");
  assert.equal(mappings.psychiatrie, "MessagesSquare");
});
