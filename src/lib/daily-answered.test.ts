// D3 — compteurs du jour : une valeur persistée ne compte que le jour même.
import assert from "node:assert/strict";
import test from "node:test";
import { dailyAnsweredToday, dailyXpToday } from "./daily-quota.ts";

const TODAY = "2026-12-09";
const YESTERDAY = "2026-12-08";

test("même jour : la valeur persistée est renvoyée", () => {
  assert.equal(dailyAnsweredToday({ key: TODAY, answered: 4, xp: 40 }, TODAY), 4);
  assert.equal(dailyXpToday({ key: TODAY, answered: 4, xp: 40 }, TODAY), 40);
});

test("jour différent : les compteurs valent 0 malgré une valeur persistée", () => {
  assert.equal(dailyAnsweredToday({ key: YESTERDAY, answered: 10, xp: 90 }, TODAY), 0);
  assert.equal(dailyXpToday({ key: YESTERDAY, answered: 10, xp: 90 }, TODAY), 0);
});

test("clé absente : 0 (pas de compteur fantôme)", () => {
  assert.equal(dailyAnsweredToday({ key: "", answered: 7, xp: 70 }, TODAY), 0);
  assert.equal(dailyXpToday({ key: "", answered: 7, xp: 70 }, TODAY), 0);
  assert.equal(dailyAnsweredToday(undefined, TODAY), 0);
  assert.equal(dailyXpToday(undefined, TODAY), 0);
});

test("même jour : les valeurs négatives ou non finies retombent à 0", () => {
  assert.equal(dailyAnsweredToday({ key: TODAY, answered: -3 }, TODAY), 0);
  assert.equal(dailyAnsweredToday({ key: TODAY, answered: NaN }, TODAY), 0);
  assert.equal(dailyXpToday({ key: TODAY, answered: 0, xp: -5 }, TODAY), 0);
  assert.equal(dailyXpToday({ key: TODAY, answered: 0, xp: NaN }, TODAY), 0);
});
