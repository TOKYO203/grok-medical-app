// LOT 14 — verrou quotidien, bonus et tirage déterministe du « Défi du jour ».
import assert from "node:assert/strict";
import test from "node:test";
import {
  canPlayDailyChallenge,
  challengeBonus,
  DAILY_CHALLENGE_BONUS_XP,
  DAILY_CHALLENGE_QUESTIONS,
  dailyChallengeDayKey,
  dailyChallengeQuestions,
  emptyDailyChallenge,
  normalizeDailyChallenge,
} from "./daily-challenge.ts";
import { seededShuffle } from "../core/quiz-engine.ts";

const SAME_DAY_MORNING = new Date(2026, 11, 12, 8, 0, 0);
const SAME_DAY_LAST_MINUTE = new Date(2026, 11, 12, 23, 59, 59);
const NEXT_DAY_MIDNIGHT = new Date(2026, 11, 13, 0, 0, 0);

test("journée sans tentative : le défi est autorisé", () => {
  assert.equal(canPlayDailyChallenge(null, SAME_DAY_MORNING), true);
  assert.equal(canPlayDailyChallenge("2026-12-11", SAME_DAY_MORNING), true);
  assert.equal(canPlayDailyChallenge("", SAME_DAY_MORNING), true);
});

test("même jour local : le défi est refusé, même à la dernière minute", () => {
  assert.equal(canPlayDailyChallenge("2026-12-12", SAME_DAY_MORNING), false);
  assert.equal(canPlayDailyChallenge("2026-12-12", SAME_DAY_LAST_MINUTE), false);
});

test("minuit local : le verrou se lève exactement au changement de jour", () => {
  assert.equal(canPlayDailyChallenge("2026-12-12", SAME_DAY_LAST_MINUTE), false);
  assert.equal(canPlayDailyChallenge("2026-12-12", NEXT_DAY_MIDNIGHT), true);
  assert.equal(dailyChallengeDayKey(NEXT_DAY_MIDNIGHT), "2026-12-13");
});

test("une trace horodatée est ramenée au JOUR LOCAL, pas au jour UTC", () => {
  // 00h05 heure locale le 12 → la même journée locale, donc refusée le soir.
  const playedAt = new Date(2026, 11, 12, 0, 5, 0).toISOString();
  assert.equal(canPlayDailyChallenge(playedAt, SAME_DAY_LAST_MINUTE), false);
  assert.equal(canPlayDailyChallenge(playedAt, NEXT_DAY_MIDNIGHT), true);
});

test("trace illisible : on ne prive jamais l'utilisateur du défi", () => {
  assert.equal(canPlayDailyChallenge("pas-une-date", SAME_DAY_MORNING), true);
  assert.equal(canPlayDailyChallenge("2026-02-31", SAME_DAY_MORNING), true);
});

test("bonus : +25 XP au seuil de 60 %, sinon 0 (barème unique)", () => {
  assert.equal(challengeBonus(3, 5), DAILY_CHALLENGE_BONUS_XP);
  assert.equal(challengeBonus(4, 5), DAILY_CHALLENGE_BONUS_XP);
  assert.equal(challengeBonus(5, 5), DAILY_CHALLENGE_BONUS_XP);
  assert.equal(challengeBonus(6, 10), DAILY_CHALLENGE_BONUS_XP);
  assert.equal(challengeBonus(2, 5), 0);
  assert.equal(challengeBonus(0, 5), 0);
});

test("bonus : total nul, score non fini ou négatif ⇒ jamais de bonus", () => {
  assert.equal(challengeBonus(0, 0), 0);
  assert.equal(challengeBonus(5, 0), 0);
  assert.equal(challengeBonus(Number.NaN, 5), 0);
  assert.equal(challengeBonus(3, Number.POSITIVE_INFINITY), 0);
  assert.equal(challengeBonus(-4, 5), 0);
});

test("barème exposé : 5 questions, 3/5 pour le bonus", () => {
  assert.equal(DAILY_CHALLENGE_QUESTIONS, 5);
  assert.equal(DAILY_CHALLENGE_BONUS_XP, 25);
  assert.equal(Math.round((3 / DAILY_CHALLENGE_QUESTIONS) * 100), 60);
});

type Candidate = { question: { id: string }; deckId: string };

function pool(ids: string[]): Candidate[] {
  return ids.map((id) => ({ question: { id }, deckId: `deck-${id}` }));
}

test("sélection déterministe : même graine ⇒ même défi (rechargement identique)", () => {
  const first = dailyChallengeQuestions(pool(["q1", "q2", "q3", "q4", "q5", "q6", "q7"]), 5, "2026-12-12");
  const second = dailyChallengeQuestions(
    pool(["q1", "q2", "q3", "q4", "q5", "q6", "q7"]),
    5,
    "2026-12-12",
  );
  assert.deepEqual(
    first.map((row) => row.question.id),
    second.map((row) => row.question.id),
  );
  assert.equal(first.length, 5);
});

test("sélection indépendante de l'ordre d'arrivée du pool", () => {
  const alphabet = ["q1", "q2", "q3", "q4", "q5", "q6", "q7", "q8"];
  const forward = dailyChallengeQuestions(pool(alphabet), 5, "2026-12-12");
  const reversed = dailyChallengeQuestions(pool([...alphabet].reverse()), 5, "2026-12-12");
  assert.deepEqual(
    forward.map((row) => row.question.id),
    reversed.map((row) => row.question.id),
  );
});

test("le tirage ne modifie pas le pool et conserve les items complets", () => {
  const source = pool(["q1", "q2", "q3", "q4", "q5", "q6"]);
  const snapshot = source.map((row) => ({ ...row, question: { ...row.question } }));
  const drawn = dailyChallengeQuestions(source, 5, "2026-12-12");
  assert.deepEqual(source, snapshot, "le pool d'origine a été muté");
  for (const row of drawn) {
    assert.equal(row.deckId, `deck-${row.question.id}`);
  }
});

test("déduplication par question et limite respectée", () => {
  const duplicated = [...pool(["q1", "q2", "q3"]), ...pool(["q2", "q3", "q4"])];
  const drawn = dailyChallengeQuestions(duplicated, 10, "2026-12-12");
  assert.deepEqual(
    drawn.map((row) => row.question.id).sort(),
    ["q1", "q2", "q3", "q4"],
  );
  assert.equal(dailyChallengeQuestions(duplicated, 2, "2026-12-12").length, 2);
  assert.deepEqual(dailyChallengeQuestions(duplicated, 0, "2026-12-12"), []);
  assert.deepEqual(dailyChallengeQuestions([], 5, "2026-12-12"), []);
});

test("jours différents : le tirage change (le défi n'est pas figé pour toujours)", () => {
  const ids = ["q1", "q2", "q3", "q4", "q5", "q6", "q7", "q8", "q9", "q10"];
  const day = dailyChallengeQuestions(pool(ids), 5, "2026-12-12").map((r) => r.question.id);
  const next = dailyChallengeQuestions(pool(ids), 5, "2026-12-13").map((r) => r.question.id);
  assert.notDeepEqual(day, next);
});

test("seededShuffle : conserve tous les éléments et ne mute pas l'entrée", () => {
  const source = [1, 2, 3, 4, 5, 6, 7];
  const out = seededShuffle(source, "graine");
  assert.deepEqual([...out].sort((a, b) => a - b), source);
  assert.deepEqual(source, [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(seededShuffle(source, "graine"), out);
});

test("normalisation du state : absent ou malformé ⇒ défaut, jamais un verrou fantôme", () => {
  assert.deepEqual(normalizeDailyChallenge(undefined), emptyDailyChallenge());
  assert.deepEqual(normalizeDailyChallenge(null), { lastPlayed: null, bestScore: 0 });
  assert.deepEqual(normalizeDailyChallenge("broken"), { lastPlayed: null, bestScore: 0 });
  assert.deepEqual(normalizeDailyChallenge({ lastPlayed: "   ", bestScore: -9 }), {
    lastPlayed: null,
    bestScore: 0,
  });
  assert.deepEqual(normalizeDailyChallenge({ lastPlayed: "2026-12-12", bestScore: Number.NaN }), {
    lastPlayed: "2026-12-12",
    bestScore: 0,
  });
  assert.deepEqual(normalizeDailyChallenge({ lastPlayed: "2026-12-12", bestScore: 4.7 }), {
    lastPlayed: "2026-12-12",
    bestScore: 4,
  });
});
