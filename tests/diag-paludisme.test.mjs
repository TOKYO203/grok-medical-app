/* DIAGNOSTIC TEMPORAIRE — paludisme (mission optimus-finalisation).
 *
 * But : savoir si le garde-fou du catalogue de pathologies passe après la
 * correction de `private/content/pathologies/paludisme.json` (4 paragraphes
 * trop courts complétés).
 *
 * 1. L'import est fait AU NIVEAU MODULE (top-level await), pas dans un `test()` :
 *    `scripts/pathologies-catalog-integrity.test.mjs` lit ses JSON au chargement
 *    du module et enregistre ses assertions auprès du runner `node:test`. Importé
 *    ainsi, ses tests s'exécutent dans le même processus avec leurs propres noms,
 *    donc la sortie reste lisible et attribuable au garde-fou d'origine.
 * 2. Le garde-fou s'arrête à la PREMIÈRE fiche fautive : une autre fiche peut
 *    donc masquer un éventuel retour en arrière sur paludisme. Le test ciblé
 *    ci-dessous rejoue, pour paludisme SEUL, la règle de longueur des paragraphes
 *    du garde-fou (>= 20 caractères après trim, script ligne 191) afin que le
 *    verdict « paludisme » soit explicite et indépendant des autres fiches.
 *
 * Ce fichier ne modifie ni le script ni la fiche.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

await import("../scripts/pathologies-catalog-integrity.test.mjs");

const paludismeUrl = new URL("../private/content/pathologies/paludisme.json", import.meta.url);

test("diagnostic ciblé — paludisme : aucun paragraphe sous 20 caractères", async () => {
  const content = JSON.parse(await readFile(paludismeUrl, "utf8"));
  assert.equal(content.kind, "pathology", "paludisme.json : kind divergent");
  assert.equal(content.slug, "paludisme", "paludisme.json : slug divergent");
  assert.ok(content.sections.length >= 4, "paludisme.json : trop peu de sections");

  const tooShort = [];
  for (const section of content.sections) {
    for (const block of section.blocks) {
      if (block.type !== "paragraph") continue;
      const length = block.text?.trim().length ?? 0;
      if (length < 20) tooShort.push(`${section.id}: ${length} caractères`);
    }
  }
  assert.deepEqual(tooShort, [], `paludisme.json : paragraphes trop courts — ${tooShort.join(", ")}`);
});
