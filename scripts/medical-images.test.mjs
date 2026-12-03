/* Garde-fou des images médicales — imagerie + histologie.
 *
 * Trois exigences produit/légal :
 *  1. toutes les images sont AUTO-HÉBERGÉES (plus de hotlink Wikimedia) ;
 *  2. la licence est explicite et dans la liste autorisée du dépôt ;
 *  3. l'attribution est complète (auteur, page source, page de licence).
 *
 * Un cas publié avec une image manquante ou sans crédit casse ce test.
 */

import assert from "node:assert/strict";
import { readdir, readFile, access } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const ALLOWED = new Set(["CC0", "CC-BY", "CC-BY-SA", "public-domain"]);

async function dataFiles(module) {
  const dir = new URL(`../src/content/data/${module}/`, import.meta.url);
  const dirPath = fileURLToPath(dir);
  const files = (await readdir(dirPath)).filter((f) => f.endsWith(".json") && f !== "_index.json");
  const out = [];
  for (const file of files) {
    out.push({ file, data: JSON.parse(await readFile(join(dirPath, file), "utf8")) });
  }
  return out;
}

test("images autohébergées : présence sur disque, licence et attribution complètes", async () => {
  let checked = 0;
  for (const module of ["imagerie", "histologie"]) {
    for (const { file, data } of await dataFiles(module)) {
      if (!data.imageUrl) continue;
      assert.match(
        data.imageUrl,
        new RegExp(`^/${module}/[a-z0-9-]+\\.webp$`),
        `${module}/${file} : imageUrl doit être un WebP local sous /${module}/`,
      );
      assert.ok(
        ALLOWED.has(data.license),
        `${module}/${file} : licence inconnue « ${data.license} »`,
      );
      assert.ok(
        typeof data.source === "string" && data.source.trim().length > 3,
        `${module}/${file} : auteur/source manquant`,
      );
      assert.match(String(data.sourceUrl), /^https:\/\//, `${module}/${file} : sourceUrl invalide`);
      if (data.license === "CC-BY" || data.license === "CC-BY-SA") {
        assert.match(
          String(data.licenseUrl),
          /^https:\/\//,
          `${module}/${file} : page de licence obligatoire pour l'attribution`,
        );
      }
      await access(new URL(`../public${data.imageUrl}`, import.meta.url));
      checked++;
    }
  }
  assert.ok(checked >= 18, `au moins 18 images attendues, ${checked} vérifiées`);
});
