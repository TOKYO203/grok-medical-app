/* Garde-fou du module « Examen clinique » (V2, multi-systèmes).
   Vérifie que chaque leçon publiée respecte le contrat consommé par
   src/lib/examen-clinique/catalog.ts : identifiants cohérents, systèmes
   connus, blocs valides, quiz dont la bonne réponse existe, checklists et
   sources bien formées. Vérifie aussi la frontière free/public vs premium/
   private : une leçon gratuite doit être un actif public, une leçon premium
   ne doit jamais fuiter dans public/. */

import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

const PUBLIC_DIR = new URL("../public/content/examen-clinique/", import.meta.url);
const PRIVATE_DIR = new URL("../private/content/examen-clinique/", import.meta.url);

const SYSTEMS = new Set(["FONDATIONS", "NEURO", "CARDIO", "RESPI", "ABDO"]);
const KINDS = new Set(["fondation", "technique", "ecos"]);
const BLOCK_TYPES = new Set(["text", "callout", "table", "list", "steps", "image"]);
const TONES = new Set(["info", "warning", "danger", "success"]);

const EXPECTED_FREE = [
  "abdo-01.json",
  "cardio-01.json",
  "fond-01.json",
  "fond-02.json",
  "fond-03.json",
  "fond-04.json",
  "fond-05.json",
  "neuro-01.json",
  "respi-01.json",
];

async function readLessons(dir) {
  const names = (await readdir(dir)).filter((name) => name.endsWith(".json")).sort();
  const lessons = [];
  for (const name of names) {
    const raw = await readFile(new URL(name, dir), "utf8");
    lessons.push({ name, data: JSON.parse(raw) });
  }
  return lessons;
}

function assertNonEmptyStrings(value, label) {
  assert.ok(Array.isArray(value) && value.length > 0, `${label} doit être un tableau non vide`);
  for (const item of value) assert.ok(typeof item === "string" && item.trim().length > 0, `${label} contient une chaîne vide`);
}

function assertLesson({ name, data }, expectedPremium) {
  assert.equal(data.id, name.replace(/\.json$/, ""), `${name}: id ne correspond pas au fichier`);
  assert.ok(SYSTEMS.has(data.system), `${name}: système inconnu (${data.system})`);
  assert.ok(Number.isInteger(data.order) && data.order >= 1, `${name}: order invalide`);
  assert.ok(typeof data.title === "string" && data.title.length > 0, `${name}: titre manquant`);
  assert.ok(Number.isInteger(data.durationMin) && data.durationMin > 0, `${name}: durée invalide`);
  assert.ok(data.kind === undefined || KINDS.has(data.kind), `${name}: kind invalide`);
  assertNonEmptyStrings(data.objectives, `${name}: objectives`);
  assertNonEmptyStrings(data.keyPoints, `${name}: keyPoints`);

  assert.ok(Array.isArray(data.content) && data.content.length > 0, `${name}: content vide`);
  for (const [index, block] of data.content.entries()) {
    assert.ok(BLOCK_TYPES.has(block.type), `${name}: bloc ${index} de type inconnu`);
    if (block.type === "callout") assert.ok(TONES.has(block.tone), `${name}: callout ${index} tone invalide`);
    if (block.type === "table") {
      assert.ok(Array.isArray(block.headers) && block.headers.length > 0, `${name}: table ${index} sans en-tête`);
      for (const row of block.rows) assert.equal(row.length, block.headers.length, `${name}: table ${index} ligne de mauvaise largeur`);
    }
  }

  assert.ok(Array.isArray(data.checkQuiz) && data.checkQuiz.length >= 3, `${name}: au moins 3 questions attendues`);
  for (const [index, question] of data.checkQuiz.entries()) {
    assert.ok(typeof question.question === "string" && question.question.length > 0, `${name}: question ${index} vide`);
    assert.ok(Array.isArray(question.choices) && question.choices.length >= 2, `${name}: question ${index} sans choix`);
    assert.ok(Number.isInteger(question.correct) && question.correct >= 0 && question.correct < question.choices.length,
      `${name}: question ${index} bonne réponse hors bornes`);
    assert.ok(typeof question.explanation === "string" && question.explanation.length > 0,
      `${name}: question ${index} sans explication`);
  }

  if (data.checklist !== undefined) {
    assert.ok(typeof data.checklist.title === "string" && data.checklist.title.length > 0, `${name}: checklist sans titre`);
    assert.ok(Array.isArray(data.checklist.items) && data.checklist.items.length >= 8, `${name}: checklist trop courte`);
    for (const [index, item] of data.checklist.items.entries()) {
      assert.ok(typeof item.label === "string" && item.label.length > 0, `${name}: checklist item ${index} sans label`);
      assert.ok(item.critical === undefined || typeof item.critical === "boolean", `${name}: checklist item ${index} critical invalide`);
    }
  }

  if (data.sources !== undefined) {
    assert.ok(Array.isArray(data.sources) && data.sources.length > 0, `${name}: sources vides`);
    for (const source of data.sources) {
      assert.ok(typeof source.title === "string" && source.title.length > 0, `${name}: source sans titre`);
      assert.ok(typeof source.citation === "string" && source.citation.length > 0, `${name}: source sans citation`);
      if (source.url !== undefined) assert.match(source.url, /^https:\/\//, `${name}: URL de source non HTTPS`);
    }
  }

  if (expectedPremium) {
    assert.ok(data.system !== "FONDATIONS" || data.id === "fond-01", `${name}: la méthode doit rester gratuite`);
  }
}

test("les leçons gratuites vivent dans public/ et les premium dans private/", async () => {
  const publicNames = (await readdir(PUBLIC_DIR)).filter((name) => name.endsWith(".json")).sort();
  const privateNames = (await readdir(PRIVATE_DIR)).filter((name) => name.endsWith(".json")).sort();

  assert.deepEqual(publicNames, EXPECTED_FREE, "liste des leçons publiques inattendue");
  assert.equal(publicNames.length + privateNames.length, 28, "le module doit compter 28 leçons");

  const publicLessons = await readLessons(PUBLIC_DIR);
  const privateLessons = await readLessons(PRIVATE_DIR);
  const ids = new Set();
  for (const lesson of publicLessons) {
    assert.ok(!ids.has(lesson.data.id), `id dupliqué : ${lesson.data.id}`);
    ids.add(lesson.data.id);
    assertLesson(lesson, false);
  }
  for (const lesson of privateLessons) {
    assert.ok(!ids.has(lesson.data.id), `id dupliqué : ${lesson.data.id}`);
    ids.add(lesson.data.id);
    assertLesson(lesson, true);
  }

  for (const lesson of publicLessons) assert.ok(lesson.data.system, `${lesson.name}: système manquant`);
  for (const lesson of privateLessons) assert.ok(!EXPECTED_FREE.includes(lesson.name), `${lesson.name}: une leçon premium ne doit pas être publique`);
});

test("chaque système possède un parcours numéroté continu de 1 à N", async () => {
  const lessons = [...(await readLessons(PUBLIC_DIR)), ...(await readLessons(PRIVATE_DIR))];
  for (const system of SYSTEMS) {
    const orders = lessons
      .filter((lesson) => lesson.data.system === system)
      .map((lesson) => lesson.data.order)
      .sort((a, b) => a - b);
    assert.ok(orders.length > 0, `${system}: aucune leçon`);
    assert.deepEqual(orders, orders.map((_, index) => index + 1), `${system}: numérotation non continue`);
  }
});
