// Livre « Signes & Syndromes » — contrat de progression (fonctions pures).
import assert from "node:assert/strict";
import test from "node:test";
import {
  BADGES,
  EMPTY_PROGRESS,
  applyAnswer,
  countersFor,
  earnedBadges,
  levelForXp,
  type SignesProgress,
} from "./progress.ts";

const NOW = new Date("2026-12-03T10:00:00Z");

function answer(progress: SignesProgress, ficheId: string, correct: boolean): SignesProgress {
  return applyAnswer(progress, { ficheId, correct, now: NOW });
}

test("une bonne réponse marque la fiche comme vue ET maîtrisée", () => {
  const next = answer(EMPTY_PROGRESS, "cushing", true);
  assert.deepEqual(next.seen, ["cushing"]);
  assert.deepEqual(next.mastered, ["cushing"]);
  assert.equal(next.streak, 1);
  assert.equal(next.attempts, 1);
  assert.equal(next.correct, 1);
  assert.equal(next.xp, 12); // 10 + bonus de série (1 × 2)
  assert.equal(next.lastPlayedOn, "2026-12-03");
  // L'état précédent n'est jamais muté.
  assert.deepEqual(EMPTY_PROGRESS.mastered, []);
});

test("une mauvaise réponse casse la série mais compte comme tentative", () => {
  const first = answer(answer(EMPTY_PROGRESS, "cushing", true), "basedow", false);
  assert.equal(first.streak, 0);
  assert.equal(first.bestStreak, 1);
  assert.equal(first.attempts, 2);
  assert.equal(first.correct, 1);
  assert.deepEqual(first.seen, ["cushing", "basedow"]);
  assert.deepEqual(first.mastered, ["cushing"]);
  assert.equal(first.xp, 14); // 12 + 2
});

test("le bonus de série est plafonné (pas de course à l'XP)", () => {
  let progress = EMPTY_PROGRESS;
  for (const id of ["a", "b", "c", "d", "e", "f", "g"]) progress = answer(progress, id, true);
  // 7 réponses justes : 10 + min(série,5)×2 à chaque fois.
  assert.equal(progress.xp, 7 * 10 + (2 + 4 + 6 + 8 + 10 + 10 + 10));
  assert.equal(progress.bestStreak, 7);
});

test("les compteurs d'un chapitre ignorent les fiches des autres chapitres", () => {
  let progress = EMPTY_PROGRESS;
  progress = answer(progress, "cushing", true);
  progress = answer(progress, "basedow", false);
  progress = answer(progress, "insuffisance-hepatique", true);

  const cardio = countersFor(progress, ["cushing", "basedow", "marfan"]);
  assert.deepEqual(cardio, {
    seen: 2,
    mastered: 1,
    total: 3,
    percent: 33,
    attempts: 3,
    successRate: 67,
  });
});

test("les badges se débloquent sur des seuils vérifiables", () => {
  const empty = earnedBadges(EMPTY_PROGRESS, 110);
  assert.deepEqual(empty, []);

  let progress = EMPTY_PROGRESS;
  progress = answer(progress, "cushing", true);
  assert.deepEqual(
    earnedBadges(progress, 110).map((badge) => badge.id),
    ["first-page"],
  );

  let streak = progress;
  for (const id of ["a", "b", "c", "d"]) streak = answer(streak, id, true);
  assert.ok(earnedBadges(streak, 110).some((badge) => badge.id === "sans-faute"));

  const half = { ...EMPTY_PROGRESS, seen: Array.from({ length: 55 }, (_, index) => `f${index}`) };
  assert.ok(earnedBadges(half, 110).some((badge) => badge.id === "explorateur"));
  assert.ok(!earnedBadges(half, 110).some((badge) => badge.id === "bibliophile"));
});

test("chaque badge a un libellé et une condition", () => {
  assert.ok(BADGES.length >= 5);
  const ids = new Set();
  for (const badge of BADGES) {
    assert.ok(badge.id && !ids.has(badge.id), `badge dupliqué : ${badge.id}`);
    assert.ok(badge.label.trim().length > 0);
    assert.ok(badge.description.trim().length > 0);
    assert.equal(typeof badge.earned, "function");
    ids.add(badge.id);
  }
});

test("le niveau avance tous les 100 XP", () => {
  assert.deepEqual(levelForXp(0), { level: 1, current: 0, next: 100 });
  assert.deepEqual(levelForXp(99), { level: 1, current: 99, next: 100 });
  assert.deepEqual(levelForXp(100), { level: 2, current: 0, next: 100 });
  assert.deepEqual(levelForXp(250), { level: 3, current: 50, next: 100 });
});
