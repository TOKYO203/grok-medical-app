/* Garde-fou LOT 1 — confiance et impression « IA ».
   Vérifie que l'encart IA de la page Cas ne fabrique plus de progression, de
   cas ou de recommandation propres à l'utilisateur, et que l'assistant reste
   présenté comme un outil pédagogique secondaire au contenu et aux sources. */

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const widget = readFileSync(
  new URL("../src/components/ai/ClinicalAIWidget.tsx", import.meta.url),
  "utf8",
);
const panel = readFileSync(
  new URL("../src/components/ai/OptimusAnalysisPanel.tsx", import.meta.url),
  "utf8",
);
const engine = readFileSync(
  new URL("../src/lib/ai/clinical-ai-engine.ts", import.meta.url),
  "utf8",
);

test("le widget lit la progression locale réelle au lieu de valeurs inventées", () => {
  assert.match(widget, /useOptimus/);
  assert.match(widget, /s\.xp/);
  assert.match(widget, /s\.casesCompleted\.length/);
  assert.match(widget, /generateClinicalInsight\(xp, completedCases\)/);

  // Aucun nombre ou cas codé en dur présenté comme personnel.
  assert.doesNotMatch(widget, /generateClinicalInsight\(\s*750\s*,\s*12\s*\)/);
  assert.doesNotMatch(widget, /recommendNextCase/);
  assert.doesNotMatch(widget, /Cas complétés\s*:\s*12/);
  assert.doesNotMatch(widget, /Prochaine recommandation/);
  assert.doesNotMatch(widget, /Intro(duction)? Cardiologie|AVC ischémique avancé/);
});

test("l'emoji robot et les libellés surclaimants ont disparu", () => {
  assert.doesNotMatch(widget, /🤖/);
  assert.doesNotMatch(widget, /IA prête/i);
  assert.doesNotMatch(widget, /Analyste clinique/i);
  assert.doesNotMatch(widget, /Analyser ce cas/);
});

test("l'assistant est clairement présenté comme un outil pédagogique", () => {
  assert.match(widget, /Tuteur pédagogique/);
  assert.match(widget, /Outil pédagogique/);
  assert.match(widget, /validation éditoriale reste humaine/);

  assert.match(panel, /Tuteur pédagogique/);
  assert.match(panel, /Outil pédagogique/);
  assert.doesNotMatch(panel, /Aide à la décision clinique/);
  assert.doesNotMatch(panel, /Prêt à analyser ce cas/);
});

test("le moteur de repère ne fabrique ni cas ni statistique", () => {
  assert.doesNotMatch(engine, /AVC ischémique avancé|Introduction Cardiologie/);
  assert.doesNotMatch(engine, /recommendNextCase/);
  assert.match(engine, /xp: number, completed: number/);
});

test("les composants IA inutilisés ont été retirés après vérification des imports", () => {
  for (const relative of [
    "../src/components/ai/AIClinicalAssistant.tsx",
    "../src/components/ai/SmartRecommendationCard.tsx",
    "../src/lib/ai/recommendation-engine.ts",
  ]) {
    assert.equal(
      existsSync(new URL(relative, import.meta.url)),
      false,
      `${relative} ne doit plus exister (aucun import, aucune route)`,
    );
  }
});
