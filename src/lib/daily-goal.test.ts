import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_DAILY_GOAL, effectiveDailyGoal } from "./daily-goal-target.ts";

test("objectif absent ou invalide : retour à DEFAULT_DAILY_GOAL (10)", () => {
  assert.equal(DEFAULT_DAILY_GOAL, 10);
  assert.equal(effectiveDailyGoal(undefined), DEFAULT_DAILY_GOAL);
  assert.equal(effectiveDailyGoal(null), DEFAULT_DAILY_GOAL);
  assert.equal(effectiveDailyGoal(0), DEFAULT_DAILY_GOAL);
  assert.equal(effectiveDailyGoal(Number.NaN), DEFAULT_DAILY_GOAL);
  assert.equal(effectiveDailyGoal(-3), DEFAULT_DAILY_GOAL);
  assert.equal(effectiveDailyGoal(101), DEFAULT_DAILY_GOAL);
  assert.equal(effectiveDailyGoal(Number.POSITIVE_INFINITY), DEFAULT_DAILY_GOAL);
});

test("objectifs proposés par l'onboarding : valeur conservée", () => {
  for (const target of [3, 6, 8, 10, 12, 24]) {
    assert.equal(effectiveDailyGoal(target), target);
  }
});

test("une cible non entière n'est pas un objectif valide", () => {
  assert.equal(effectiveDailyGoal(3.5), DEFAULT_DAILY_GOAL);
  assert.equal(effectiveDailyGoal(100), 100);
});
