#!/usr/bin/env node
/**
 * Génère les catalogues PUBLICS et les actifs PRIVÉS depuis la source gelée
 * `src/content/data/*.json` (pentest 2026-11-09 §1/§14/§15).
 *
 * AVANT : `public/data/*.json` était une copie BRUTE de la source — les 775
 * questions des decks Pro, les 33 cas cliniques Pro (218 Kio) et les 43 QCM
 * de démarche étaient servis en clair par le CDN, sans jeton.
 *
 * MAINTENANT, pour chaque catalogue :
 *   • `public/data/<name>.json` est une PROJECTION publique : les decks Pro
 *     gardent leurs métadonnées (titre, spécialité, `questionCount`) mais
 *     perdent `questions` ; les cas Pro perdent `patient`/`steps`/
 *     `diagnosis`/`management`/`pitfall`/`keyTakeaway` ; les démarches
 *     perdent `steps`/`synthesis` (la vignette reste, c'est un teaser).
 *   • `private/content/<famille>/<id>.json` porte l'objet COMPLET, servi
 *     uniquement par le garde `/content/$type/$file` contre un jeton de
 *     contenu (`Authorization: Bearer`), comme les pathologies et signes.
 *
 * Les fiches enrichies de démarches vivent dans `private/content/demarches/`
 * (source éditoriale VERSIONNÉE depuis l'inversion du 2026-11-29) : elles sont
 * servies sous jeton et retirées de tout artefact publié par
 * `scripts/strip-demarches-from-dist.mjs`.
 *
 * Déploiement 2026-11-10 : prod = Worker `optimus-medical-prod` (64 MiB) ;
 * le projet Pages (25 MiB) ne peut plus embarquer ce contenu et est à pause.
 *
 * Tout démarrage Vite (dev, build, preview — variantes :cloudflare/:netlify/
 * :worker comprises) régénère les dérivés AVANT que Vite ne copie `public/`
 * vers la sortie : le déploiement ne peut plus jamais publier le contenu
 * payant en clair. Les dossiers `private/content/{decks,cases,diagnostics}/`
 * sont générés (gitignore) depuis `src/content/data` ; `demarches/` est
 * désormais une source versionnée, donc plus générée.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Le workspace root (ce fichier vit dans `<root>/scripts/`). */
export function projectRoot() {
  return dirname(dirname(fileURLToPath(import.meta.url)));
}

/** Écriture atomique : un lecteur parallèle voit l'ancien ou le nouveau fichier. */
function atomicWriteText(dest, text) {
  mkdirSync(dirname(dest), { recursive: true });
  const tmp = `${dest}.catalog-sync-tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, dest);
}

function writeIfChanged(dest, text) {
  if (existsSync(dest) && readFileSync(dest, "utf8") === text) return false;
  atomicWriteText(dest, text);
  return true;
}

const serialize = (value) => `${JSON.stringify(value, null, 2)}\n`;

/**
 * Un deck Pro devient une carte de catalogue : métadonnées, jamais les
 * questions. Un deck GRATUIT garde ses questions et sa grille de correction
 * (`correct`, correction immédiate) mais perd l'explication — modèle freemium
 * v2 (docs/MODEL-FREEMIUM.md, chantier 1) : « le gratuit fait goûter, le
 * premium fait passer ». L'explication est servie aux sessions premium/essai
 * par POST /api/quiz/answer.
 */
function publicDeck(deck) {
  if (deck.access_policy?.tier !== "pro") {
    if (!Array.isArray(deck.questions)) return deck;
    return {
      ...deck,
      questions: deck.questions.map((question) => {
        if (!question || typeof question !== "object") return question;
        const { explanation: _explanation, ...rest } = question;
        return rest;
      }),
    };
  }
  const { questions, ...rest } = deck;
  const all = Array.isArray(questions) ? questions : [];
  /*
   * Aperçu Premium HONNÊTE : trois questions publiques maximum, avec leur
   * correction et leur explication, pour que le bouton « Essayer 3 questions »
   * tienne sa promesse sans ouvrir le module complet. Le champ est séparé de
   * `questions` : la progression continue de se calculer sur le catalogue
   * privé complet, jamais sur l'échantillon.
   */
  const previewQuestions = all.slice(0, 3).map((question) => {
    if (!question || typeof question !== "object") return question;
    const { sources: _sources, ...sample } = question;
    return { ...sample, sources: [] };
  });
  return {
    ...rest,
    questions: [],
    questionCount: all.length,
    previewQuestions,
  };
}

/** Un cas clinique Pro garde son résumé (teaser), jamais le dossier complet. */
const CASE_PROJECTION_FIELDS = [
  "id", "title", "specialty", "studyYear", "difficulty", "summary", "access", "related",
];

function publicClinicalCase(item) {
  if (item.access !== "pro") return item;
  const projection = {};
  for (const field of CASE_PROJECTION_FIELDS) {
    if (item[field] !== undefined) projection[field] = item[field];
  }
  // Le teaser Pro porte toujours ses liens « à lire ensuite » : le contrat de
  // scripts/freemium-explanations.test.mjs fixe la liste exacte des clés du
  // teaser — vide si la source ne définit aucun cas relié.
  if (projection.related === undefined) projection.related = [];
  return projection;
}

/** Une démarche garde sa vignette (teaser), jamais les QCM ni la synthèse. */
const DIAGNOSTIC_PROJECTION_FIELDS = ["id", "title", "specialty", "vignette"];

function publicDiagnostic(item) {
  const projection = {};
  for (const field of DIAGNOSTIC_PROJECTION_FIELDS) {
    if (item[field] !== undefined) projection[field] = item[field];
  }
  return projection;
}

/** Nom de fichier privé sûr pour chaque famille (aucune traversée possible). */
const SAFE_ID = /^[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*$/;

// Projections exportées pour les tests (scripts/freemium-explanations.test.mjs).
export { publicDeck, publicClinicalCase, publicDiagnostic };

function privateFileName(id) {
  if (typeof id !== "string" || !SAFE_ID.test(id)) {
    throw new Error(`identifiant non utilisable comme fichier privé : ${JSON.stringify(id)}`);
  }
  return `${id}.json`;
}

/**
 * INVERSION 2026-11-29 — `private/content/demarches/` est la source éditoriale
 * VERSIONNÉE des 43 fiches : le sync ne les copie plus depuis `public/`.
 * L'ancienne copie publique (1,1 Mio) gonflait le garde-fou des actifs publics
 * et laissait 43 fiches dans l'artefact Vercel, hors de la couverture du
 * strip. Aucune synchronisation n'est donc nécessaire ici : la source est
 * committée et servie sous jeton par `/content/$type/$file` ; le strip retire
 * toute copie résiduelle des artefacts. L'existence de la source est verrouillée
 * par `scripts/public-content-leak.test.mjs` (test « la source des démarches
 * est privée »), pas ici : le sync doit rester utilisable sur un workspace
 * temporaire qui ne porte que `src/content/data`.
 */

/**
 * Régénère les projections publiques et les actifs privés depuis la source.
 * Retourne la liste des catalogues resynchronisés (vide = déjà à jour).
 */
export function syncCatalogData({ root = projectRoot(), log = () => {} } = {}) {
  const srcDir = join(root, "src", "content", "data");
  const destDir = join(root, "public", "data");
  mkdirSync(destDir, { recursive: true });
  const synced = [];

  const generate = (name, { project, family }) => {
    const src = join(srcDir, name);
    // Pas de source : on ne touche jamais la copie (repli explicite).
    if (!existsSync(src)) return;
    const source = JSON.parse(readFileSync(src, "utf8"));
    if (!Array.isArray(source)) throw new Error(`${name} : la source n'est pas un tableau`);

    const familyDir = join(root, "private", "content", family);
    let changed = false;

    for (const item of source) {
      const text = serialize(item);
      if (writeIfChanged(join(familyDir, privateFileName(item.id)), text)) changed = true;
    }
    // Un actif privé qui n'existe plus dans la source est retiré (contenu retiré).
    if (existsSync(familyDir)) {
      const expected = new Set(source.map((item) => `${item.id}.json`));
      for (const name_ of readdirSync(familyDir)) {
        if (name_.endsWith(".json") && !expected.has(name_)) {
          rmSync(join(familyDir, name_), { force: true });
          changed = true;
        }
      }
    }

    const publicText = serialize(source.map(project));
    if (writeIfChanged(join(destDir, name), publicText)) changed = true;
    if (changed) synced.push(name);
  };

  generate("decks.json", { project: publicDeck, family: "decks" });
  generate("cases.json", { project: publicClinicalCase, family: "cases" });
  generate("diagnostics.json", { project: publicDiagnostic, family: "diagnostics" });

  if (synced.length > 0) {
    log(`[catalog-sync] ${synced.join(", ")} : projections publiques + actifs privés régénérés`);
  }
  return synced;
}

// Exécution directe UNIQUEMENT : le test doit pouvoir importer ce module sans
// réécrire les catalogues du dépôt. L'ancienne condition comparait le chemin du
// module à `<cwd>/scripts/sync-catalog-data.mjs` — vraie à chaque import lancé
// depuis la racine, d'où des écritures concurrentes pendant la suite de tests
// (échecs intermittents de public-content-leak / ENOTEMPTY, 2026-11-27).
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const synced = syncCatalogData({ log: console.log });
  if (synced.length === 0) console.log("[catalog-sync] catalogues déjà à jour");
}

