// L4-2 — XP hebdo et série normalisés à l'affichage (jamais périmés).
import assert from "node:assert/strict";
import test from "node:test";
import { effectiveStreak, weekKeyFor, weeklyXpForDisplay } from "./period-window.ts";

const NOW = new Date(2026, 11, 9, 12, 0, 0);
const CURRENT_WEEK = weekKeyFor(NOW);
const TODAY = "2026-12-09";
const YESTERDAY = "2026-12-08";
const TWO_DAYS_AGO = "2026-12-07";

test("semaine courante : l'XP hebdo persisté est affiché", () => {
  assert.equal(weeklyXpForDisplay(CURRENT_WEEK, 120, NOW), 120);
  assert.equal(weeklyXpForDisplay(CURRENT_WEEK, 0, NOW), 0);
});

test("semaine périmée : 0, même si la valeur persistée est élevée", () => {
  assert.notEqual("1999-W01", CURRENT_WEEK);
  assert.equal(weeklyXpForDisplay("1999-W01", 480, NOW), 0);
  assert.equal(weeklyXpForDisplay("", 75, NOW), 0);
});

test("XP hebdo non fini ou négatif : retombe à 0 (jamais affiché brut)", () => {
  assert.equal(weeklyXpForDisplay(CURRENT_WEEK, Number.NaN, NOW), 0);
  assert.equal(weeklyXpForDisplay(CURRENT_WEEK, -40, NOW), 0);
  assert.equal(weeklyXpForDisplay(CURRENT_WEEK, Number.POSITIVE_INFINITY, NOW), 0);
});

test("série : activité aujourd'hui ou hier = série intacte", () => {
  assert.equal(effectiveStreak(TODAY, 5, NOW), 5);
  assert.equal(effectiveStreak(YESTERDAY, 12, NOW), 12);
});

test("série : dernière activité avant hier = série rompue (0)", () => {
  assert.equal(effectiveStreak(TWO_DAYS_AGO, 30, NOW), 0);
  assert.equal(effectiveStreak("2026-11-30", 4, NOW), 0);
});

test("série : absente ou nulle = 0, jamais une série fantôme", () => {
  assert.equal(effectiveStreak("", 9, NOW), 0);
  assert.equal(effectiveStreak(TODAY, 0, NOW), 0);
  assert.equal(effectiveStreak(TODAY, Number.NaN, NOW), 0);
  assert.equal(effectiveStreak(TODAY, -3, NOW), 0);
});

test("clé de semaine : stable et au format attendu", () => {
  assert.match(CURRENT_WEEK, /^\d{4}-W\d{1,2}$/);
  assert.equal(weekKeyFor(NOW), CURRENT_WEEK);
  assert.equal(weekKeyFor(NOW.getTime()), CURRENT_WEEK);
});
