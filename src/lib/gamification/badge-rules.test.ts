// L4-4 — règles de badges : questions uniques, module entièrement vu, seuil cardio.
import assert from "node:assert/strict";
import test from "node:test";
import {
  CARDIO_MIN_QUESTIONS,
  cardioAccuracy,
  fullySeenDecks,
  uniqueQuestionsSeen,
} from "./badge-rules.ts";

test("questions uniques : une carte revue reste UNE question", () => {
  const progress = {
    cardio: { seen: { q1: { correct: 4, wrong: 0 }, q2: { correct: 1, wrong: 3 } } },
    tropical: { seen: { q3: { correct: 1, wrong: 0 } } },
  };
  assert.equal(uniqueQuestionsSeen(progress), 3);
});

test("questions uniques : progression vide ou absente = 0", () => {
  assert.equal(uniqueQuestionsSeen({}), 0);
  assert.equal(uniqueQuestionsSeen({ cardio: { seen: {} } }), 0);
  assert.equal(uniqueQuestionsSeen(undefined), 0);
});

test("module entièrement vu : toutes les questions du deck sont nécessaires", () => {
  const decks = [
    { id: "a", questions: [{ id: "q1" }, { id: "q2" }] },
    { id: "b", questions: [{ id: "q3" }] },
  ];
  const progress = { a: { seen: { q1: {} } }, b: { seen: { q3: {} } } };
  assert.equal(fullySeenDecks(decks, progress), 1);
  assert.equal(
    fullySeenDecks(decks, { a: { seen: { q1: {}, q2: {} } }, b: { seen: { q3: {} } } }),
    2,
  );
});

test("module entièrement vu : un deck sans question ne compte jamais", () => {
  const decks = [{ id: "empty", questions: [] }];
  assert.equal(fullySeenDecks(decks, { empty: { seen: { q1: {} } } }), 0);
});

test("module entièrement vu : un deck dupliqué ne compte qu'une fois", () => {
  const deck = { id: "a", questions: [{ id: "q1" }] };
  assert.equal(fullySeenDecks([deck, { ...deck }], { a: { seen: { q1: {} } } }), 1);
});

test("module entièrement vu : deck absent de la progression = 0", () => {
  const decks = [{ id: "a", questions: [{ id: "q1" }] }];
  assert.equal(fullySeenDecks(decks, {}), 0);
  assert.equal(fullySeenDecks(decks, undefined), 0);
  assert.equal(fullySeenDecks(undefined, { a: { seen: { q1: {} } } }), 0);
});

test("cardio : le seuil explicite est de 6 questions", () => {
  assert.equal(CARDIO_MIN_QUESTIONS, 6);
  const five = Object.fromEntries(
    Array.from({ length: 5 }, (_, index) => [`q${index}`, { correct: 1, wrong: 0 }]),
  );
  assert.equal(cardioAccuracy(five), null);
});

test("cardio : précision calculée sur les tentatives, seuil 90 %", () => {
  const seen = Object.fromEntries(
    Array.from({ length: 6 }, (_, index) => [`q${index}`, { correct: 1, wrong: 0 }]),
  );
  assert.equal(cardioAccuracy(seen), 1);

  const nineOfTen = {
    ...Object.fromEntries(
      Array.from({ length: 9 }, (_, index) => [`q${index}`, { correct: 1, wrong: 0 }]),
    ),
    q9: { correct: 0, wrong: 1 },
  };
  assert.equal(cardioAccuracy(nineOfTen), 0.9);

  const below = {
    ...Object.fromEntries(
      Array.from({ length: 5 }, (_, index) => [`q${index}`, { correct: 1, wrong: 0 }]),
    ),
    q5: { correct: 0, wrong: 1 },
  };
  assert.ok((cardioAccuracy(below) ?? 0) < 0.9);
});

test("cardio : sans tentative réelle, aucune précision (jamais 100 % par défaut)", () => {
  const seen = Object.fromEntries(
    Array.from({ length: 6 }, (_, index) => [`q${index}`, { correct: 0, wrong: 0 }]),
  );
  assert.equal(cardioAccuracy(seen), null);
  assert.equal(cardioAccuracy({}), null);
  assert.equal(cardioAccuracy(undefined), null);
});
