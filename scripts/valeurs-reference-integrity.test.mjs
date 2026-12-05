import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const DATA_DIR = fileURLToPath(new URL("../src/content/data/valeurs-reference/", import.meta.url));

function readJson(fileName) {
  return JSON.parse(readFileSync(join(DATA_DIR, fileName), "utf8"));
}

const files = readdirSync(DATA_DIR).filter((file) => file.endsWith(".json"));
const dataFiles = files.filter((file) => file !== "_index.json");
const index = readJson("_index.json");
const entries = dataFiles.flatMap((file) =>
  readJson(file).values.map((value) => ({ ...value, __file: file })),
);

test("l’index des catégories correspond exactement aux fiches", () => {
  const counts = new Map();
  for (const entry of entries) {
    counts.set(entry.category, (counts.get(entry.category) ?? 0) + 1);
  }

  assert.equal(index.categories.length, dataFiles.length);
  for (const category of index.categories) {
    assert.equal(
      counts.get(category.id),
      category.count,
      `compteur incohérent pour ${category.id}`,
    );
    assert.ok(category.label.trim().length > 0, `libellé manquant pour ${category.id}`);
  }

  assert.deepEqual(
    [...counts.keys()].sort(),
    index.categories.map((category) => category.id).sort(),
    "une catégorie de fiche n’est pas déclarée dans _index.json",
  );
});

test("chaque fiche décrit le dosage, le prélèvement et ses sources", () => {
  for (const entry of entries) {
    assert.match(entry.id, /^[a-z0-9-]+$/, `id invalide : ${entry.id}`);
    assert.ok(entry.name?.trim(), `nom manquant : ${entry.id}`);
    assert.equal(
      entry.category,
      entry.__file.replace(/\.json$/, ""),
      `catégorie/fichier incohérents : ${entry.id}`,
    );
    assert.ok(
      Array.isArray(entry.ranges) && entry.ranges.length > 0,
      `plage manquante : ${entry.id}`,
    );
    assert.ok(
      Array.isArray(entry.indications) && entry.indications.length > 0,
      `indications du dosage manquantes : ${entry.id}`,
    );
    assert.ok(entry.sample?.tube, `tube de prélèvement manquant : ${entry.id}`);
    assert.ok(
      Array.isArray(entry.sources) && entry.sources.length > 0,
      `sources manquantes : ${entry.id}`,
    );
    assert.ok(
      Array.isArray(entry.sample?.precautions) && entry.sample.precautions.length > 0,
      `précautions de prélèvement manquantes : ${entry.id}`,
    );
  }
});

test("les intervalles et seuils d’alerte sont cohérents", () => {
  for (const entry of entries) {
    for (const range of entry.ranges) {
      if (range.min !== null)
        assert.equal(typeof range.min, "number", `min non numérique : ${entry.id}`);
      if (range.max !== null)
        assert.equal(typeof range.max, "number", `max non numérique : ${entry.id}`);
      if (range.min !== null && range.max !== null) {
        assert.ok(range.min < range.max, `intervalle inversé : ${entry.id} / ${range.label}`);
      }
      assert.ok(range.unit !== undefined, `unité manquante : ${entry.id}`);
    }

    const critical = entry.critical;
    if (!critical) continue;
    if (critical.low != null)
      assert.equal(typeof critical.low, "number", `seuil bas invalide : ${entry.id}`);
    if (critical.high != null)
      assert.equal(typeof critical.high, "number", `seuil haut invalide : ${entry.id}`);
    if (critical.low != null && critical.high != null) {
      assert.ok(critical.low < critical.high, `seuils d’alerte incohérents : ${entry.id}`);
    }
  }
});

test("les identifiants et les renvois croisés sont valides", () => {
  const ids = new Set();
  for (const entry of entries) {
    assert.ok(!ids.has(entry.id), `identifiant dupliqué : ${entry.id}`);
    ids.add(entry.id);
  }

  for (const entry of entries) {
    for (const relatedId of entry.related ?? []) {
      assert.notEqual(relatedId, entry.id, `auto-référence : ${entry.id}`);
      assert.ok(ids.has(relatedId), `fiche liée inconnue : ${entry.id} → ${relatedId}`);
    }
    for (const conversion of entry.conversions ?? []) {
      assert.ok(
        Number.isFinite(conversion.factor) && conversion.factor > 0,
        `facteur invalide : ${entry.id}`,
      );
      assert.ok(conversion.from && conversion.to, `conversion incomplète : ${entry.id}`);
    }
  }
});

test("le catalogue couvre les grands champs d’utilisation clinique", () => {
  assert.ok(entries.length >= 40, `catalogue trop maigre : ${entries.length} fiches`);
  assert.ok(index.categories.length >= 8, `catégories insuffisantes : ${index.categories.length}`);
  assert.ok(
    entries.filter((entry) => entry.critical).length >= 15,
    "trop peu de fiches exposent un seuil d’alerte",
  );
});
