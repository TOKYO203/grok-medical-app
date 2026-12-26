#!/usr/bin/env node
/**
 * Contrats structurels complémentaires aux tests HTTP de
 * src/server/quiz-answer-handler.test.ts : câblage route/sanitizer/lecteurs.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CHECKOUT = join(fileURLToPath(import.meta.url), "..", "..");
const readSource = (path) => readFileSync(join(CHECKOUT, path), "utf8");

test("la route de contenu délègue au handler protégé qui sanitise les familles QCM", () => {
  const route = readSource("src/routes/content.$type.$file.ts");
  const handler = readSource("src/server/protected-content-handler.ts");
  assert.ok(route.includes("createProtectedContentGetHandler"));
  assert.ok(route.includes("return handleProtectedContent(request, type, file)"));
  assert.ok(
    handler.includes('SERVER_SCORED_FAMILIES = new Set<ProtectedContentFamily>(["decks", "diagnostics"])'),
    "le handler doit protéger les familles decks et diagnostics",
  );
  assert.ok(handler.includes("sanitizeQuizAsset"), "le handler doit appliquer sanitizeQuizAsset");
  assert.ok(handler.includes("Object.values(assets).map"), "le catalogue groupé doit projeter chaque actif");
  assert.ok(
    handler.includes("return deps.jsonResponse(projectAsset("),
    "le fichier individuel doit servir l'actif sanitise",
  );
});

test("le module de sanitisation retire correct et explanation", () => {
  const sanitizer = readSource("src/lib/content/quiz-sanitize.server.ts");
  assert.ok(
    /const \{ correct: _correct, explanation: _explanation, \.\.\.rest \} = entry;/.test(sanitizer),
    "les deux champs de correction doivent être retirés par déstructuration",
  );
  assert.ok(
    sanitizer.includes('family === "decks" ? sanitizeDeckAsset(asset) : sanitizeDiagnosticAsset(asset)'),
    "l'aiguillage par famille doit couvrir decks et diagnostics",
  );
});

test("la route HTTP réelle délègue au handler testé avec les dépendances serveur", () => {
  const route = readSource("src/routes/api.quiz.answer.ts");
  assert.ok(route.includes("createQuizAnswerPostHandler"), "la route doit utiliser le handler testé");
  assert.ok(route.includes("authenticate,"), "la route doit injecter la garde réelle");
  assert.ok(route.includes("readAllProtectedAssets,"), "la route doit injecter le stockage protégé");
  assert.ok(
    route.includes("POST: async ({ request }) => handleQuizAnswer(request)"),
    "la requête HTTP doit être transmise au handler sans transformation",
  );

  const handler = readSource("src/server/quiz-answer-handler.ts");
  const idxRate = handler.indexOf("await deps.rateLimitRequest(");
  const idxAuth = handler.indexOf("await deps.authenticate(request)");
  const idxRead = handler.indexOf("await deps.readAllProtectedAssets(");
  assert.ok(idxRate > -1 && idxAuth > -1 && idxRead > -1, "quota, garde et lecture doivent exister");
  assert.ok(idxRate < idxAuth, "le quota doit précéder l'authentification");
  assert.ok(idxAuth < idxRead, "aucune lecture d'actif avant authentification (fail closed)");
  assert.ok(
    handler.includes('new Set<string>(["decks", "diagnostics"])'),
    "seules les familles QCM sont corrigeables",
  );
  assert.ok(handler.includes('"Cache-Control": "no-store"'), "la correction ne doit jamais être mise en cache");
});

test("les lecteurs clients passent par la correction serveur pour le contenu premium", () => {
  const player = readSource("src/components/quiz-player.tsx");
  assert.ok(player.includes('"/api/quiz/answer"'));
  assert.ok(player.includes("fetchWithAuth"));
  assert.ok(player.includes("q.correct !== undefined"));
  assert.ok(player.includes("Réessayer"));

  const demarche = readSource("src/routes/demarche.$id.tsx");
  assert.ok(demarche.includes('"/api/quiz/answer"'));
  assert.ok(demarche.includes('family: "diagnostics"'));
});

test("les types déclarent la grille de correction comme optionnelle", () => {
  const types = readSource("src/core/types.ts");
  const questionBlock = types.slice(types.indexOf("export type Question"), types.indexOf("export type Chapter"));
  assert.ok(questionBlock.includes("correct?: number;") && questionBlock.includes("explanation?: string;"));
  const stepBlock = types.slice(types.indexOf("export type DiagnosticStep"), types.indexOf("export type DiagnosticCase"));
  assert.ok(stepBlock.includes("correct?: number;") && stepBlock.includes("explanation?: string;"));
});
