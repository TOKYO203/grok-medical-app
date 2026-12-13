// P3 (Lot 7) — déduplication de la sélection du jour : O(n), ordre conservé,
// premier gagnant. Le contrat testé ici est celui dont dépend le compteur du
// CTA d'accueil (« Commencer avec N questions ») : un identifiant ne peut
// apparaître qu'une fois, même s'il est partagé par deux decks.
import assert from "node:assert/strict";
import test from "node:test";

import { dedupeByQuestionId, pickTodayQuestions } from "./quiz-engine.ts";
import type { Deck } from "./types.ts";

function row(questionId: string, deckId = "deck-a") {
  return { deckId, question: { id: questionId } };
}

function deck(id: string, questionIds: string[]): Deck {
  return {
    id,
    questions: questionIds.map((questionId) => ({ id: questionId })),
  } as unknown as Deck;
}

test("la déduplication renvoie le PREMIER élément de chaque identifiant", () => {
  const first = row("q1", "deck-a");
  const second = row("q1", "deck-b");
  const result = dedupeByQuestionId([first, row("q2"), second]);

  assert.deepEqual(
    result.map((entry) => entry.question.id),
    ["q1", "q2"],
  );
  assert.equal(result[0], first, "le premier porteur de l'id est conservé");
});

test("la déduplication conserve l'ordre d'entrée", () => {
  const result = dedupeByQuestionId([
    row("q3"),
    row("q1"),
    row("q2"),
    row("q1"),
    row("q3"),
    row("q4"),
  ]);
  assert.deepEqual(
    result.map((entry) => entry.question.id),
    ["q3", "q1", "q2", "q4"],
  );
});

test("un tableau vide reste vide", () => {
  assert.deepEqual(dedupeByQuestionId([]), []);
});

test("pickTodayQuestions ne renvoie jamais deux fois la même question", () => {
  const decks = [deck("deck-a", ["q1", "q2"]), deck("deck-b", ["q1", "q3"])];
  const picked = pickTodayQuestions(decks, {}, 10);

  const ids = picked.map((entry) => entry.question.id);
  assert.equal(new Set(ids).size, ids.length, "aucun doublon dans la sélection");
  assert.deepEqual([...ids].sort(), ["q1", "q2", "q3"]);
});

test("pickTodayQuestions respecte la limite demandée", () => {
  const decks = [deck("deck-a", ["q1", "q2", "q3", "q4", "q5"])];
  assert.equal(pickTodayQuestions(decks, {}, 2).length, 2);
  assert.equal(pickTodayQuestions(decks, {}, 10).length, 5);
});
