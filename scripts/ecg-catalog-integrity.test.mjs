import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

const read = (relativePath) => readFile(new URL(`../${relativePath}`, import.meta.url), "utf8");
const ecgDirectory = new URL("../src/content/data/ecg/", import.meta.url);

/**
 * Garde-fou du catalogue ECG (bug « Cas ECG introuvable », 2026-10-10) :
 * `_index.json` liste 23 cas, mais `catalog.ts` n'enregistrait que `normal-001.json`.
 * Résultat : `getEcg()` renvoyait `undefined` pour 22 cas → la page détail affichait
 * « Cas ECG introuvable ». Ce test verrouille la correspondance index ↔ contenu,
 * et la précision clinique : `ischemia: "lesion-sous-epicardique"` UNIQUEMENT
 * sur les 2 cas IDM (ecg-1-2-idm-etalonnage, ecg-4-6-pacemaker-idm).
 */
test("every indexed ECG case is registered in the catalog loader", async () => {
  const [indexRaw, catalogSource] = await Promise.all([
    read("src/content/data/ecg/_index.json"),
    read("src/lib/ecg/catalog.ts"),
  ]);
  const index = JSON.parse(indexRaw);

  assert.equal(new Set(index.cases.map((c) => c.id)).size, index.cases.length, "duplicate ECG id");

  for (const entry of index.cases) {
    assert.match(
      catalogSource,
      new RegExp(`"${entry.file.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"\\s*:`),
      `catalog.ts does not register ${entry.file} (case ${entry.id} → "Cas ECG introuvable")`,
    );
  }
});

test("every ECG JSON file on disk is referenced by the index", async () => {
  const [indexRaw, files] = await Promise.all([read("src/content/data/ecg/_index.json"), readdir(ecgDirectory)]);
  const index = JSON.parse(indexRaw);
  const referenced = new Set(index.cases.map((c) => c.file));
  for (const file of files.filter((f) => f.endsWith(".json") && f !== "_index.json")) {
    assert.ok(referenced.has(file), `${file} is orphaned (not listed in _index.json)`);
  }
});

test("ischemia lesion-sous-epicardique is set on exactly the two IDM cases", async () => {
  const files = await readdir(ecgDirectory);
  const ischemic = [];
  for (const file of files.filter((f) => f.endsWith(".json") && f !== "_index.json")) {
    const data = JSON.parse(await read(`src/content/data/ecg/${file}`));
    if (data.ischemia === "lesion-sous-epicardique") ischemic.push(file);
  }
  assert.deepEqual(ischemic.sort(), ["ecg-1-2-idm-etalonnage.json", "ecg-4-6-pacemaker-idm.json"]);
});

test("catalog exposes an integrity helper for indexed-but-unregistered cases", async () => {
  const catalogSource = await read("src/lib/ecg/catalog.ts");
  assert.match(catalogSource, /export function missingEcgFiles/);
});

/* ═══════════════════════════════════════════════════════════════════════
   Parcours pédagogique A→E — cohérence des leçons (2026-12).
   Le hub affiche `_lecons.json` ; `catalog.ts` importe CHAQUE fichier.
   Une leçon listée mais non importée = page « Leçon introuvable ».
   ═══════════════════════════════════════════════════════════════════════ */
test("parcours ECG : chaque leçon listée existe, est importée et est exploitable", async () => {
  const catalogSource = await read("src/lib/ecg/parcours/catalog.ts");
  const caseIndex = JSON.parse(await read("src/content/data/ecg/_index.json"));
  const caseIds = new Set(caseIndex.cases.map((c) => c.id));
  const seenIds = new Set();
  let lessonCount = 0;

  for (const level of ["A", "B", "C", "D", "E"]) {
    const dir = `src/content/data/ecg/parcours/${level}`;
    const indexRaw = await read(`${dir}/_lecons.json`);
    const index = JSON.parse(indexRaw);
    assert.equal(index.level, level, `${level} : niveau du manifeste`);
    assert.ok(Array.isArray(index.lessons) && index.lessons.length > 0, `${level} : leçons absentes`);

    const listed = new Set();
    const orders = new Set();
    for (const meta of index.lessons) {
      assert.match(meta.id, /^[A-E]-\d{2}$/, `${meta.id} : identifiant invalide`);
      assert.ok(!seenIds.has(meta.id), `${meta.id} : identifiant dupliqué`);
      seenIds.add(meta.id);
      assert.equal(meta.level, level, `${meta.id} : niveau incohérent`);
      assert.ok(!orders.has(meta.order), `${meta.id} : ordre dupliqué dans ${level}`);
      orders.add(meta.order);

      const files = await readdir(new URL(`../${dir}/`, import.meta.url));
      const match = files.find((f) => f.startsWith(`${meta.id}-`) && f.endsWith(".json"));
      assert.ok(match, `${meta.id} : aucun fichier ${meta.id}-*.json`);
      listed.add(match);

      const lesson = JSON.parse(await read(`${dir}/${match}`));
      assert.equal(lesson.id, meta.id, `${meta.id} : id du fichier`);
      assert.equal(lesson.level, level, `${meta.id} : niveau du fichier`);
      assert.equal(lesson.order, meta.order, `${meta.id} : order du fichier`);
      assert.equal(lesson.title, meta.title, `${meta.id} : titre fichier/manifeste`);
      assert.ok(Array.isArray(lesson.objectives) && lesson.objectives.length >= 2, `${meta.id} : objectifs`);
      assert.ok(Array.isArray(lesson.content) && lesson.content.length >= 3, `${meta.id} : contenu`);
      assert.ok(Array.isArray(lesson.keyPoints) && lesson.keyPoints.length >= 3, `${meta.id} : keyPoints`);
      assert.ok(Array.isArray(lesson.checkQuiz) && lesson.checkQuiz.length >= 2, `${meta.id} : quiz`);
      for (const [qi, q] of lesson.checkQuiz.entries()) {
        assert.ok(q.question && q.explanation, `${meta.id} quiz ${qi} : question/explication`);
        assert.ok(Array.isArray(q.choices) && q.choices.length >= 2, `${meta.id} quiz ${qi} : choix`);
        assert.ok(q.correct >= 0 && q.correct < q.choices.length, `${meta.id} quiz ${qi} : bonne réponse`);
      }
      if (lesson.caseStudy) {
        assert.ok(caseIds.has(lesson.caseStudy), `${meta.id} : cas d'application inconnu (${lesson.caseStudy})`);
      }

      const escaped = match.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      assert.match(catalogSource, new RegExp(`${escaped}"`), `${meta.id} : ${match} non importé par catalog.ts`);
      lessonCount++;
    }

    const allFiles = (await readdir(new URL(`../${dir}/`, import.meta.url))).filter(
      (f) => f.endsWith(".json") && f !== "_lecons.json",
    );
    for (const file of allFiles) {
      assert.ok(listed.has(file), `${level}/${file} : fichier orphelin (absent de _lecons.json)`);
    }
  }

  assert.ok(lessonCount >= 27, `au moins 27 leçons attendues, trouvées ${lessonCount}`);
});

test("parcours ECG : le niveau A couvre la méthode complète de lecture", async () => {
  const dir = "src/content/data/ecg/parcours/A";
  const index = JSON.parse(await read(`${dir}/_lecons.json`));
  const titles = index.lessons.map((l) => l.title.toLowerCase()).join(" | ");
  for (const attendu of ["papier", "dérivations", "axe", "étapes", "normal", "pièges"]) {
    assert.ok(titles.includes(attendu), `niveau A : thème manquant « ${attendu} »`);
  }
});

