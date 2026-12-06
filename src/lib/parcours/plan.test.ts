import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { listCurricula } from "../../content/curriculum.ts";
import type { Deck, DeckProgress, ReviewStats } from "../../core/types.ts";
import { buildParcoursPlans, pickStarterPlan, pickSuccessorPlan } from "./plan.ts";

const decks = JSON.parse(
  readFileSync(new URL("../../content/data/decks.json", import.meta.url), "utf8"),
) as Deck[];

const freeAccess = (deck: Deck) => deck.access_policy.tier === "free";

function stats(): ReviewStats {
  return {
    correct: 1,
    wrong: 0,
    lastReview: Date.now(),
    nextReview: Date.now() + 86_400_000,
    stability: 1,
    difficulty: 0.3,
    repetitions: 1,
    successes: 1,
    failures: 0,
  };
}

function planInput(overrides: {
  progress?: Record<string, DeckProgress>;
  prioritySubjects?: string[];
  studyYear?: number;
  userLevel?: "L1" | "L3" | "L5";
  decks?: Deck[];
} = {}) {
  return {
    curricula: listCurricula(),
    decks: overrides.decks ?? decks,
    progress: overrides.progress ?? {},
    profile: {
      studyYear: overrides.studyYear ?? 5,
      prioritySubjects: overrides.prioritySubjects ?? ["Cardiologie"],
    },
    userLevel: overrides.userLevel ?? "L5",
    isAccessible: freeAccess,
  } as const;
}

/**
 * Garde-fous de la route /parcours : le parcours recommandé, l'étape courante
 * et les coches doivent tous découler des données réelles (curriculum,
 * `deckProgressPct`, droits d'accès). Aucune étape ne peut être cochée sans
 * progression.
 */

test("nouveau profil : un parcours recommandé et une prochaine étape existent", () => {
  const plans = buildParcoursPlans(planInput());
  const recommended = plans[0];

  assert.ok(recommended, "aucun parcours recommandé");
  assert.equal(recommended.specialtyId, "cardio");
  assert.equal(recommended.id, "cardio:sca");
  assert.ok(recommended.nextStep, "aucune prochaine étape");
  assert.equal(recommended.nextStep?.deckId, "cardio-sca-l2");
  assert.equal(recommended.steps.length, 5);
});

test("sans accès Premium, l'étape verrouillée propose un aperçu et non « Commencer »", () => {
  const plans = buildParcoursPlans(planInput());
  const recommended = plans[0];

  assert.equal(recommended.nextStep?.accessible, false);
  assert.equal(recommended.nextStep?.state, "locked");
  assert.equal(recommended.ctaKind, "preview");
});

test("étape terminée : la coche vient de deckProgressPct, pas d'un état manuel", () => {
  const anatomie = decks.find((deck) => deck.id === "anatomie");
  assert.ok(anatomie);
  const seen = Object.fromEntries(anatomie.questions.map((question) => [question.id, stats()]));

  const plans = buildParcoursPlans(
    planInput({
      prioritySubjects: ["Anatomie"],
      studyYear: 1,
      userLevel: "L1",
      progress: {
        anatomie: { seen, completedLessons: [0, 1, 2, 3, 4] },
      },
    }),
  );

  const recommended = plans[0];
  assert.ok(recommended);
  const step = recommended.steps.find((entry) => entry.deckId === "anatomie");
  assert.ok(step);
  assert.equal(step.state, "done");
  assert.ok(recommended.currentStep);
  assert.notEqual(recommended.currentStep?.deckId, "anatomie");
});

test("étape commencée : le parcours recommande de reprendre", () => {
  const plans = buildParcoursPlans(
    planInput({
      prioritySubjects: ["Anatomie"],
      studyYear: 1,
      userLevel: "L1",
      progress: {
        anatomie: { seen: { "an-1": stats() }, completedLessons: [0] },
      },
    }),
  );

  const recommended = plans[0];
  assert.ok(recommended);
  assert.equal(recommended.currentStep?.deckId, "anatomie");
  assert.equal(recommended.currentStep?.state, "current");
  assert.equal(recommended.ctaKind, "resume");
  assert.equal(recommended.hasProgress, true);
});

test("une étape absente du catalogue est « bientôt disponible », jamais une action", () => {
  const plans = buildParcoursPlans(
    planInput({
      prioritySubjects: ["Anatomie"],
      studyYear: 1,
      userLevel: "L1",
      decks: decks.filter((deck) => deck.id !== "anatomie"),
    }),
  );

  const recommended = plans[0];
  assert.ok(recommended);
  const step = recommended.steps.find((entry) => entry.deckId === "anatomie");
  assert.ok(step);
  assert.equal(step.state, "unavailable");
  assert.equal(step.available, false);
  assert.notEqual(recommended.currentStep?.deckId, "anatomie");
});

test("un parcours recommandé verrouillé propose un démarrage gratuit accessible", () => {
  const plans = buildParcoursPlans(planInput());
  const recommended = plans[0];
  assert.ok(recommended);
  assert.equal(recommended.nextStep?.accessible, false);

  const starter = pickStarterPlan(plans, recommended.id);
  assert.ok(starter, "aucun parcours gratuit de démarrage");
  assert.equal(starter.id, "fondamentaux:decouverte");
  assert.ok(starter.nextStep?.accessible, "la première étape gratuite doit être accessible");
  assert.ok((starter.nextStep?.questionCount ?? 0) > 0);
  assert.ok((starter.nextStep?.minutes ?? 0) >= 3);
});

test("la recommandation explique pourquoi elle est proposée", () => {
  const plans = buildParcoursPlans(planInput());
  const recommended = plans[0];
  assert.ok(recommended);
  assert.ok(recommended.reasons.length > 0);
  assert.match(recommended.reasons.join(" · "), /Cardiologie/);
});

test("un parcours entièrement terminé est signalé comme tel", () => {
  const anatomy = decks.find((deck) => deck.id === "anatomie");
  const physio = decks.find((deck) => deck.id === "physio");
  const pharmaco = decks.find((deck) => deck.id === "pharmaco");
  const semio = decks.find((deck) => deck.id === "semio");
  assert.ok(anatomy && physio && pharmaco && semio);

  const progress: Record<string, DeckProgress> = {};
  for (const deck of [anatomy, physio, pharmaco, semio]) {
    progress[deck.id] = {
      seen: Object.fromEntries(deck.questions.map((question) => [question.id, stats()])),
      completedLessons: [0, 1, 2, 3, 4],
    };
  }

  const plans = buildParcoursPlans(
    planInput({
      prioritySubjects: ["Anatomie"],
      studyYear: 1,
      userLevel: "L1",
      progress,
    }),
  );

  const recommended = plans[0];
  assert.ok(recommended);
  assert.equal(recommended.id, "fondamentaux:decouverte");
  assert.equal(recommended.isComplete, true);
  assert.equal(recommended.ctaKind, "complete");
  assert.equal(recommended.progressPct, 100);
  assert.equal(recommended.nextStep, null);
});

test("un parcours terminé propose un successeur accessible", () => {
  const anatomy = decks.find((deck) => deck.id === "anatomie");
  const physio = decks.find((deck) => deck.id === "physio");
  const pharmaco = decks.find((deck) => deck.id === "pharmaco");
  const semio = decks.find((deck) => deck.id === "semio");
  assert.ok(anatomy && physio && pharmaco && semio);

  const progress: Record<string, DeckProgress> = {};
  for (const deck of [anatomy, physio, pharmaco, semio]) {
    progress[deck.id] = {
      seen: Object.fromEntries(deck.questions.map((question) => [question.id, stats()])),
      completedLessons: [0, 1, 2, 3, 4],
    };
  }

  const plans = buildParcoursPlans({
    curricula: listCurricula(),
    decks,
    progress,
    profile: { studyYear: 1, prioritySubjects: ["Anatomie"] },
    userLevel: "L1",
    isAccessible: () => true,
  });
  const completed = plans.find((plan) => plan.isComplete);
  assert.ok(completed);
  const successor = pickSuccessorPlan(plans, completed.id);
  assert.ok(successor);
  assert.notEqual(successor.id, completed.id);
  assert.equal(successor.isComplete, false);
  assert.equal(successor.nextStep?.accessible, true);
});
