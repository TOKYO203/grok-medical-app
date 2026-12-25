import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

/* Les FICHES ont QUITTÉ le dossier publié (session Sécurité Premium S1) : elles
   vivent dans `private/content/pathologies/`, hors de `public/`, et ne sortent
   du serveur que contre un jeton de contenu (`/content/$type/$file`). Ce test
   verrouille le manifeste, la présence des actifs privés, et l'absence de tout
   contenu dans le graphe client. Seul le MANIFESTE reste dans `src/`, pour que
   `/programme` affiche les liens sans télécharger de contenu. */

const contentDir = new URL("../private/content/pathologies/", import.meta.url);
const manifestDir = new URL("../src/content/data/pathologies/", import.meta.url);
const readContent = (name) => readFile(new URL(name, contentDir), "utf8").then(JSON.parse);
const readManifest = (name) => readFile(new URL(name, manifestDir), "utf8").then(JSON.parse);

const [index, programme, programmeCatalogue, decks, cases, catalogSource] = await Promise.all([
  readManifest("_index.json"),
  readFile(new URL("../src/content/data/programmes/madagascar-2025.json", import.meta.url), "utf8").then(
    JSON.parse,
  ),
  readFile(new URL("../src/content/data/programmes/_index.json", import.meta.url), "utf8").then(JSON.parse),
  readFile(new URL("../src/content/data/decks.json", import.meta.url), "utf8").then(JSON.parse),
  readFile(new URL("../src/content/data/cases.json", import.meta.url), "utf8").then(JSON.parse),
  readFile(new URL("../src/lib/pathologies/catalog.ts", import.meta.url), "utf8"),
]);

/** Identifiant du référentiel national dont le contenu est `madagascar-2025.json`. */
const PROGRAMME_ID = "madagascar-2025";

const TONES = new Set(["urgence", "prudence", "reflexe", "retenir", "memo"]);
const REVIEW_STATUSES = new Set([
  "pending-medical-review",
  "in-medical-review",
  "reviewed",
  "deprecated",
]);

/** Items du référentiel national, dans l'ordre officiel (ordinal = position). */
const programmeItems = programme.sections.flatMap((section) =>
  section.items.map((item) => ({ ...item, sectionId: section.id, sectionLabel: section.label })),
);
const programmeById = new Map(programmeItems.map((item) => [item.id, item]));
const ordinalOf = new Map(programmeItems.map((item, i) => [item.id, i + 1]));

const DECK_IDS = new Set(decks.map((deck) => deck.id));
const CASE_IDS = new Set(cases.map((item) => item.id));

/** Actifs réellement présents dans `private/content/pathologies/`. */
const presentFiles = new Set(
  (await readdir(contentDir)).filter((name) => name.endsWith(".json")),
);

/** Fichiers de contenu restés dans `src/` (il ne doit plus y en avoir). */
const straySourceFiles = (await readdir(manifestDir)).filter(
  (name) => name.endsWith(".json") && name !== "_index.json",
);

const availableEntries = index.fiches.filter((entry) => entry.status === "available");

test("le manifeste des fiches pointe vers des fichiers existants et des items connus", () => {
  assert.ok(Array.isArray(index.fiches) && index.fiches.length >= 1, "manifeste vide");
  assert.ok(
    programmeCatalogue.programmes.some((entry) => entry.id === PROGRAMME_ID),
    `référentiel ${PROGRAMME_ID} absent du catalogue`,
  );

  for (const key of ["slug", "programmeId", "file"]) {
    const values = index.fiches.map((entry) => entry[key]);
    assert.equal(new Set(values).size, values.length, `${key}: doublon dans le manifeste`);
  }

  for (const entry of index.fiches) {
    const item = programmeById.get(entry.programmeId);
    assert.ok(item, `item de programme inconnu : ${entry.programmeId}`);
    assert.equal(entry.programmeOrdinal, ordinalOf.get(entry.programmeId), `${entry.programmeId}: ordinal divergent`);
    assert.equal(entry.title, item.title, `${entry.programmeId}: titre divergent du référentiel`);
    assert.equal(entry.specialty, item.specialty, `${entry.programmeId}: spécialité divergente`);
    assert.match(entry.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, `slug invalide : ${entry.slug}`);
    assert.ok(["available", "planned"].includes(entry.status), `statut invalide : ${entry.status}`);
    assert.ok(presentFiles.has(entry.file), `fichier déclaré absent : ${entry.file}`);
  }
});

test("aucun fichier de fiche n'est orphelin (tout fichier est déclaré)", () => {
  const declared = new Set(index.fiches.map((entry) => entry.file));
  for (const file of presentFiles) {
    assert.ok(declared.has(file), `fichier orphelin (non déclaré dans _index.json) : ${file}`);
  }
});

test("le contenu a quitté src/ : aucune fiche n'est un module JavaScript", () => {
  assert.deepEqual(
    straySourceFiles,
    [],
    "des fiches sont encore dans src/content/data/pathologies/ : elles seraient " +
      "compilées dans un chunk (elles doivent vivre dans private/content/pathologies/)",
  );

  // ⚠️ Verrou de sécurité : plus AUCUNE fiche dans le dossier publié, sinon le
  // CDN la servirait en clair à qui connaît l'URL, sans jeton.
  const publishedDir = new URL("../public/content/pathologies/", import.meta.url);
  assert.equal(
    existsSync(publishedDir),
    false,
    "public/content/pathologies/ est réapparu : les fiches seraient servies sans jeton",
  );
});

test("le chargeur passe par le garde de contenu, sans import statique de JSON", () => {
  assert.ok(availableEntries.length >= 1, "aucune fiche disponible");

  // Aucun JSON de fiche ne doit être importé (statique OU dynamique) : le
  // bundle ne doit contenir que la base d'URL publique.
  assert.doesNotMatch(
    catalogSource,
    /import\s*\([^)]*\.json/,
    "catalog.ts importe encore un JSON de contenu : il reviendrait dans le bundle",
  );
  for (const entry of availableEntries) {
    assert.ok(
      !catalogSource.includes(entry.file),
      `catalog.ts référence nommément ${entry.file} : la liste des fiches doit venir du manifeste`,
    );
    assert.ok(presentFiles.has(entry.file), `${entry.file}: actif absent de private/content/pathologies/`);
  }

  // Le manifeste (module pur) porte la base publique ; le chargeur la consomme.
  const manifestSource = readFileSync(new URL("../src/lib/pathologies/manifest.ts", import.meta.url), "utf8");
  assert.match(
    manifestSource,
    /PATHOLOGY_ASSET_BASE = "\/content\/pathologies"/,
    "la base publique des fiches doit rester /content/pathologies",
  );
  // Navigateur : appel protégé (jeton joint). Serveur : fonction serveur gardée.
  assert.match(
    catalogSource,
    /fetchWithAuth\(/,
    "le chargeur doit appeler l'actif protégé avec fetchWithAuth() (jeton de contenu joint)",
  );
  assert.match(catalogSource, /createServerFn/, "le chemin SSR doit rester une fonction serveur");

  const readerSource = readFileSync(
    new URL("../src/lib/pathologies/asset-reader.server.ts", import.meta.url),
    "utf8",
  );
  assert.match(
    readerSource,
    /authenticateCurrentRequest\(/,
    "le lecteur serveur doit vérifier le jeton de la requête courante (sinon porte dérobée)",
  );
  assert.match(
    readerSource,
    /readProtectedAsset\(/,
    "le lecteur serveur doit lire les actifs privés, plus le CDN",
  );
});

test("chaque fiche disponible est complète et rattachée au bon item du programme", async () => {
  for (const entry of availableEntries) {
    const content = await readContent(entry.file);

    assert.equal(content.kind, "pathology", `${entry.file}: kind divergent`);
    assert.equal(content.slug, entry.slug, `${entry.file}: slug divergent`);
    assert.equal(content.title, entry.title, `${entry.file}: titre divergent`);
    assert.equal(content.reviewStatus, content.editorial?.reviewStatus, `${entry.file}: états de relecture incohérents`);
    assert.ok(REVIEW_STATUSES.has(content.reviewStatus), `${entry.file}: état de relecture inconnu`);
    assert.ok(content.objective?.trim().length >= 20, `${entry.file}: objectif trop court`);
    assert.match(content.updatedAt, /^\d{4}-\d{2}-\d{2}$/, `${entry.file}: date invalide`);

    // Rattachement au référentiel : le slug EST l'identifiant d'item.
    const item = programmeById.get(content.slug);
    assert.ok(item, `${entry.file}: aucun item « ${content.slug} » dans le référentiel`);
    assert.equal(content.curriculum?.referential?.programme, PROGRAMME_ID, `${entry.file}: référentiel divergent`);
    assert.equal(content.curriculum.referential.title, item.title, `${entry.file}: titre d'item divergent`);
    assert.equal(content.curriculum.specialty, item.specialty, `${entry.file}: spécialité divergente`);

    // 1. Fiche — sections, blocs, tons
    assert.ok(content.sections.length >= 4, `${entry.file}: trop peu de sections`);
    const sectionIds = content.sections.map((section) => section.id);
    assert.equal(new Set(sectionIds).size, sectionIds.length, `${entry.file}: section id dupliqué`);
    const sourceIds = new Set(content.sources.map((source) => source.id));
    const tonesSeen = new Set();

    for (const section of content.sections) {
      assert.ok(section.title?.trim(), `${entry.file}/${section.id}: titre de section absent`);
      assert.ok(section.blocks.length >= 1, `${entry.file}/${section.id}: section vide`);
      for (const block of section.blocks) {
        if (block.type === "paragraph") {
          assert.ok(block.text?.trim().length >= 20, `${entry.file}/${section.id}: paragraphe trop court`);
        } else if (block.type === "list") {
          assert.ok(block.items?.length >= 1, `${entry.file}/${section.id}: liste vide`);
          for (const item of block.items) {
            assert.ok(item?.trim().length >= 5, `${entry.file}/${section.id}: item trop court`);
          }
        } else if (block.type === "table") {
          assert.ok(block.columns?.length >= 2, `${entry.file}/${section.id}: colonnes insuffisantes`);
          assert.ok(block.rows?.length >= 1, `${entry.file}/${section.id}: table sans ligne`);
          for (const row of block.rows) {
            assert.equal(row.length, block.columns.length, `${entry.file}/${section.id}: ligne de table mal alignée`);
          }
        } else if (block.type === "callout") {
          assert.ok(TONES.has(block.tone), `${entry.file}/${section.id}: ton de callout invalide`);
          assert.ok(block.title?.trim(), `${entry.file}/${section.id}: callout sans titre`);
          assert.ok(block.text?.trim().length >= 20, `${entry.file}/${section.id}: callout trop court`);
          tonesSeen.add(block.tone);
        } else if (block.type === "image") {
          assert.ok(block.src?.trim(), `${entry.file}/${section.id}: image sans src`);
          assert.ok(
            block.alt?.trim().length >= 10,
            `${entry.file}/${section.id}: texte alternatif trop court (accessibilité)`,
          );
          assert.match(
            block.src,
            /^(?:\/content\/images\/|https:\/\/)/,
            `${entry.file}/${section.id}: src d'image doit être interne (/content/images/) ou HTTPS`,
          );
          assert.ok(block.credit?.trim(), `${entry.file}/${section.id}: image sans crédit d'auteur`);
          assert.ok(block.license?.trim(), `${entry.file}/${section.id}: image sans licence`);
          if (block.sourceUrl) {
            assert.match(block.sourceUrl, /^https:\/\//, `${entry.file}/${section.id}: sourceUrl non HTTPS`);
          }
          if (block.caption !== undefined) {
            assert.ok(
              block.caption.trim().length >= 5,
              `${entry.file}/${section.id}: légende d'image trop courte`,
            );
          }
        } else {
          assert.fail(`${entry.file}/${section.id}: type de bloc inconnu « ${block.type} »`);
        }
      }

      // Traçabilité : une source de section doit exister en pied de fiche.
      for (const source of section.sources ?? []) {
        assert.ok(sourceIds.has(source.id), `${entry.file}/${section.id}: source de section inconnue ${source.id}`);
      }
    }

    // Une fiche de pathologie doit porter AU MOINS un encadré d'urgence : c'est
    // ce qui distingue un contenu de cours d'un résumé de définitions.
    assert.ok(tonesSeen.has("urgence"), `${entry.file}: aucun encadré « urgence »`);

    // 2. Mnémoniques — le contrat de RENDU, pas seulement la présence du champ.
    //    `FicheView` fait `mnemonic.entries.map(...)` : un mnémonique écrit avec
    //    une autre forme (`expansion` / `detail`) passait tous les contrôles
    //    précédents et faisait planter le rendu SSR (« Cannot read properties of
    //    undefined (reading 'map') ») — incident du batch 1 (HTA, Diabète).
    const mnemonicIds = [];
    for (const mnemonic of content.mnemonics ?? []) {
      mnemonicIds.push(mnemonic.id);
      assert.ok(mnemonic.id?.trim(), `${entry.file}: mnémonique sans id`);
      assert.ok(mnemonic.label?.trim(), `${entry.file}/${mnemonic.id}: mnémonique sans label`);
      assert.ok(
        Array.isArray(mnemonic.entries) && mnemonic.entries.length >= 2,
        `${entry.file}/${mnemonic.id}: « entries » doit être un tableau d'au moins 2 lettres (forme rendue par FicheView)`,
      );
      if (mnemonic.intro !== undefined) {
        assert.ok(mnemonic.intro.trim().length >= 5, `${entry.file}/${mnemonic.id}: intro trop courte`);
      }
      for (const item of mnemonic.entries) {
        assert.ok(item.key?.trim(), `${entry.file}/${mnemonic.id}: entrée sans clé`);
        assert.ok(item.term?.trim().length >= 8, `${entry.file}/${mnemonic.id}: entrée « ${item.key} » trop courte`);
      }
    }
    assert.equal(
      new Set(mnemonicIds).size,
      mnemonicIds.length,
      `${entry.file}: identifiant de mnémonique dupliqué`,
    );

    // 3. Flashcards
    assert.ok(content.flashcards.length >= 10, `${entry.file}: trop peu de flashcards`);
    const cardIds = content.flashcards.map((card) => card.id);
    assert.equal(new Set(cardIds).size, cardIds.length, `${entry.file}: flashcard id dupliqué`);
    for (const card of content.flashcards) {
      assert.ok(card.front?.trim().length >= 8, `${entry.file}/${card.id}: recto trop court`);
      assert.ok(card.back?.trim().length >= 8, `${entry.file}/${card.id}: verso trop court`);
    }

    // 4. Mindmap — graphe valide et identifiants uniques
    const mapIds = [content.mindmap.root.id];
    assert.ok(content.mindmap.root.label?.trim(), `${entry.file}: racine sans label`);
    assert.ok(content.mindmap.root.detail?.trim(), `${entry.file}: racine sans détail`);
    assert.ok(content.mindmap.branches.length >= 4, `${entry.file}: trop peu de branches`);
    for (const branch of content.mindmap.branches) {
      mapIds.push(branch.id);
      assert.ok(branch.label?.trim(), `${entry.file}/${branch.id}: branche sans label`);
      assert.ok(branch.detail?.trim().length >= 20, `${entry.file}/${branch.id}: branche sans détail`);
      assert.ok(branch.children?.length >= 1, `${entry.file}/${branch.id}: branche sans enfant`);
      if (branch.tone) assert.ok(TONES.has(branch.tone), `${entry.file}/${branch.id}: ton invalide`);
      for (const child of branch.children) {
        mapIds.push(child.id);
        assert.ok(child.label?.trim(), `${entry.file}/${branch.id}: enfant sans label`);
        for (const leaf of child.leaves ?? []) {
          mapIds.push(leaf.id);
          assert.ok(leaf.label?.trim(), `${entry.file}/${branch.id}: feuille sans label`);
        }
      }
    }
    assert.equal(new Set(mapIds).size, mapIds.length, `${entry.file}: identifiant de mindmap dupliqué`);

    // 5. Références
    assert.ok(content.sources.length >= 2, `${entry.file}: références absentes`);
    for (const source of content.sources) {
      assert.ok(source.title?.trim(), `${entry.file}: source sans titre`);
      assert.ok(source.citation?.trim(), `${entry.file}: source sans citation`);
      if (source.url) assert.match(source.url, /^https:\/\//, `${entry.file}: URL non HTTPS`);
      if (source.verifiedAt) {
        assert.match(source.verifiedAt, /^\d{4}-\d{2}-\d{2}$/, `${entry.file}: date de vérification invalide`);
      }
    }

    // 6. Contenus compagnons — jamais de référence morte
    for (const deckId of content.related?.deckIds ?? []) {
      assert.ok(DECK_IDS.has(deckId), `${entry.file}: deck inconnu « ${deckId} »`);
    }
    for (const caseId of content.related?.caseIds ?? []) {
      assert.ok(CASE_IDS.has(caseId), `${entry.file}: cas clinique inconnu « ${caseId} »`);
    }

    // 7. Honnêteté éditoriale : une fiche non relue ne peut pas se dire relue
    if (content.reviewStatus !== "reviewed") {
      assert.equal(content.editorial.reviewedBy, null, `${entry.file}: relecteur annoncé sans validation`);
      assert.ok(content.editorial.verificationNotes?.length >= 1, `${entry.file}: aucune note de vérification`);
      assert.ok(content.editorial.reformulation?.trim().length >= 20, `${entry.file}: reformulation non documentée`);
      assert.ok(content.editorial.qcChecklist?.length >= 1, `${entry.file}: contrôle qualité vide`);
    }
  }
});


test("le manifeste décrit le stockage et la distribution protégés des fiches", () => {
  assert.match(index.purpose, /private\\/content\\/pathologies\\//);
  assert.match(index.purpose, /\\/content\\/pathologies\\/\\{file\\}/);
  assert.match(index.purpose, /jeton de contenu/);
  assert.doesNotMatch(index.purpose, /CDN public|public\\/content\\/pathologies/);
});
