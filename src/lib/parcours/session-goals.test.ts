import assert from "node:assert/strict";
import test from "node:test";

import type { ParcoursPlan, ParcoursStep, ParcoursStepState } from "./plan.ts";
import {
  buildSessionGoals,
  parsePersonalObjectives,
  serializePersonalObjectives,
  SESSION_GOALS_STORAGE_KEY,
  togglePersonalObjective,
} from "./session-goals.ts";

function step(state: ParcoursStepState, overrides: Partial<ParcoursStep> = {}): ParcoursStep {
  return {
    deckId: "anatomie",
    title: "Anatomie",
    subtitle: "",
    label: "Bases",
    level: "L1",
    studyYear: 1,
    questionCount: 10,
    minutes: 7,
    progress: state === "done" ? 100 : state === "current" ? 40 : 0,
    accessible: state !== "locked" && state !== "unavailable",
    available: state !== "unavailable",
    state,
    current: state === "current",
    ...overrides,
  };
}

function plan(currentState: ParcoursStepState): ParcoursPlan {
  const current = step(currentState);
  return {
    id: "fondamentaux:decouverte",
    specialtyId: "fondamentaux",
    specialtyLabel: "Fondamentaux & Sémiologie",
    specialtyIcon: "🎓",
    label: "Fondamentaux & Sémiologie",
    icon: "🎓",
    description: "",
    steps: [current],
    currentIndex: 0,
    currentStep: currentState === "done" ? null : current,
    nextStep: currentState === "done" ? null : current,
    doneCount: 0,
    accessibleCount: 1,
    hasProgress: currentState === "current",
    isComplete: currentState === "done",
    progressPct: 0,
    positionLabel: "Étape 1 sur 1",
    reasons: [],
    ctaKind:
      currentState === "locked"
        ? "preview"
        : currentState === "done"
          ? "complete"
          : currentState === "current"
            ? "resume"
            : "start",
  };
}

/**
 * Les objectifs de séance ne proposent que des actions réellement disponibles.
 * La coche personnelle est un choix local daté, jamais une coche pédagogique.
 */

test("trois objectifs au maximum, seulement si leur action est disponible", () => {
  const goals = buildSessionGoals({
    plan: plan("current"),
    dueCount: 3,
    accessibleCase: { id: "CARDIO-IC-001", title: "Dyspnée et œdèmes" },
  });

  assert.deepEqual(
    goals.map((goal) => goal.id),
    ["current-step", "review", "case"],
  );
  assert.match(goals[1]?.detail ?? "", /3 questions/);
});

test("une étape verrouillée ne propose pas « terminer l'étape en cours »", () => {
  const goals = buildSessionGoals({
    plan: plan("locked"),
    dueCount: 0,
    accessibleCase: { id: "CARDIO-IC-001", title: "Dyspnée et œdèmes" },
  });

  assert.deepEqual(
    goals.map((goal) => goal.id),
    ["case"],
  );
});

test("aucune révision proposée quand aucune question n'est due", () => {
  const goals = buildSessionGoals({
    plan: plan("current"),
    dueCount: 0,
    accessibleCase: null,
  });

  assert.deepEqual(
    goals.map((goal) => goal.id),
    ["current-step"],
  );
});

test("les objectifs personnels sont conservés pour le jour et remis à zéro le lendemain", () => {
  const today = "2025-01-02";
  const raw = serializePersonalObjectives(["review", "case"], today);

  assert.deepEqual(parsePersonalObjectives(raw, today), ["review", "case"]);
  assert.deepEqual(parsePersonalObjectives(raw, "2025-01-03"), []);
  assert.deepEqual(parsePersonalObjectives("pas du json", today), []);
  assert.deepEqual(parsePersonalObjectives(null, today), []);
  assert.equal(SESSION_GOALS_STORAGE_KEY, "optimus.sessionGoals.v1");
});

test("cocher puis décocher un objectif personnel ne touche pas aux autres", () => {
  assert.deepEqual(togglePersonalObjective(["review"], "case"), ["review", "case"]);
  assert.deepEqual(togglePersonalObjective(["review", "case"], "review"), ["case"]);
  assert.deepEqual(togglePersonalObjective([], "current-step"), ["current-step"]);
});
