import assert from "node:assert/strict";
import test from "node:test";
import {
  countReviewedToday,
  deriveReviewState,
  deriveTestAction,
  localDayWindow,
  type ReviewEventLike,
} from "./today-plan-state.ts";

/** Événement de synchronisation, réduit à ce que lit `countReviewedToday`. */
function event(type: string, questionId: string, createdAt: number): ReviewEventLike {
  return { type, createdAt, payload: { questionId, mode: type === "REVIEW_COMPLETED" ? "revue" : "lesson" } };
}

test("corpus vide : état unavailable, même sans carte due", () => {
  assert.equal(
    deriveReviewState({ hasContent: false, dueCount: 0, reviewedToday: 0 }),
    "unavailable",
  );
  assert.equal(
    deriveReviewState({ hasContent: false, dueCount: 3, reviewedToday: 5 }),
    "unavailable",
  );
});

test("compte neuf : aucune carte due et aucune révision → none-due, jamais « Fait »", () => {
  assert.equal(
    deriveReviewState({ hasContent: true, dueCount: 0, reviewedToday: 0 }),
    "none-due",
  );
});

test("compte ayant tout vu (session du jour vide) : none-due, pas unavailable", () => {
  // Le corpus est plein mais aucune carte n'est due et aucune n'est neuve :
  // c'est exactement l'état d'une session vide, pas un corpus vide.
  assert.equal(
    deriveReviewState({ hasContent: true, dueCount: 0, reviewedToday: 0 }),
    "none-due",
  );
});

test("compte actif avec cartes dues : état due, le compteur prime", () => {
  assert.equal(deriveReviewState({ hasContent: true, dueCount: 4, reviewedToday: 0 }), "due");
  // Des révisions déjà faites ne masquent pas les cartes encore dues.
  assert.equal(deriveReviewState({ hasContent: true, dueCount: 2, reviewedToday: 6 }), "due");
});

test("compte actif ayant tout révisé aujourd'hui : completed", () => {
  assert.equal(
    deriveReviewState({ hasContent: true, dueCount: 0, reviewedToday: 2 }),
    "completed",
  );
});

test("aucune carte due mais aucune révision du jour : none-due", () => {
  assert.equal(
    deriveReviewState({ hasContent: true, dueCount: 0, reviewedToday: 0 }),
    "none-due",
  );
});

test("UX-01C — étape 3 : corpus vide → bibliothèque, corpus disponible → examen", () => {
  // Corpus vide (hasContent=false) : /examen ne servirait aucune question.
  // L'étape doit proposer la découverte du catalogue (/bibliotheque), route
  // existante, et ne jamais être désignée comme l'action du moment.
  assert.equal(deriveTestAction(false), "library");
  // Comportement inchangé dès qu'au moins une question existe — y compris
  // quand la session du jour est vide (tout vu) : l'examen reste possible.
  assert.equal(deriveTestAction(true), "exam");
});

test("M2 — une activité HORS revue (leçon, examen) ne produit jamais « Fait »", () => {
  // C'est exactement le bug QA : `recordAnswer` applique la répétition espacée
  // pour tous les modes, donc une réponse en leçon laisse repetitions >= 2 et
  // lastReview = aujourd'hui dans la progression. Sans preuve de mode revue,
  // la journée ne doit PAS être comptée comme révisée.
  const now = new Date(2026, 4, 12, 15, 30, 0).getTime();
  const morning = new Date(2026, 4, 12, 8, 0, 0).getTime();

  const decks = [{ id: "deck-cardio", questions: [{ id: "q1" }, { id: "q2" }] }];
  const progress = {
    "deck-cardio": {
      seen: {
        q1: { lastReview: morning, repetitions: 4 }, // répétée, mais en leçon
        q2: { lastReview: morning, repetitions: 3 }, // répétée, mais en examen
      },
    },
  };
  // Seule preuve disponible : des événements QUESTION_ANSWERED (leçon/examen).
  const events = [
    event("QUESTION_ANSWERED", "q1", morning),
    event("QUESTION_ANSWERED", "q2", now),
  ];

  const reviewedToday = countReviewedToday(decks, progress, events, now);
  assert.equal(reviewedToday, 0);
  // Aucune carte due + aucune révision prouvée → état factuel, sans pastille.
  assert.equal(deriveReviewState({ hasContent: true, dueCount: 0, reviewedToday }), "none-due");
});

test("une révision en mode revue aujourd'hui est prouvée par REVIEW_COMPLETED", () => {
  const now = new Date(2026, 4, 12, 15, 30, 0).getTime();
  const morning = new Date(2026, 4, 12, 8, 0, 0).getTime();

  const decks = [{ id: "deck-cardio", questions: [{ id: "q1" }, { id: "q2" }, { id: "q3" }] }];
  const progress = {
    "deck-cardio": {
      seen: {
        q1: { lastReview: morning, repetitions: 2 },
        q2: { lastReview: now, repetitions: 1 }, // première revue en mode revue
        q3: { lastReview: morning, repetitions: 5 }, // revue d'hier : hors fenêtre
      },
    },
  };
  const events = [
    event("REVIEW_COMPLETED", "q1", morning),
    event("REVIEW_COMPLETED", "q2", now),
    event("REVIEW_COMPLETED", "q3", new Date(2026, 4, 11, 22, 0, 0).getTime()),
  ];

  assert.equal(countReviewedToday(decks, progress, events, now), 2);
  assert.equal(deriveReviewState({ hasContent: true, dueCount: 0, reviewedToday: 2 }), "completed");
  // Un historique vide reste à zéro : pas de faux « terminé ».
  assert.equal(countReviewedToday(decks, {}, events, now), 0);
  // Aucune preuve de mode : zéro, même si la progression dit « vue aujourd'hui ».
  assert.equal(countReviewedToday(decks, progress, [], now), 0);
});

test("bornes du jour local : minuit inclus, minuit suivant exclu, 0 et futur exclus", () => {
  const now = new Date(2026, 4, 12, 15, 30, 0).getTime();
  const { start, end } = localDayWindow(now);
  assert.ok(start < now && now < end);
  assert.equal(new Date(start).getHours(), 0);

  const progress = {
    "deck-cardio": {
      seen: {
        midnight: { lastReview: start, repetitions: 2 }, // minuit local : INCLUS
        nextMidnight: { lastReview: end, repetitions: 2 }, // minuit suivant : EXCLU
        zero: { lastReview: 0, repetitions: 2 }, // epoch (1970) : EXCLU
        future: { lastReview: now + 24 * 60 * 60 * 1000, repetitions: 2 }, // demain : EXCLU
      },
    },
  };
  const decks = [
    {
      id: "deck-cardio",
      questions: [{ id: "midnight" }, { id: "nextMidnight" }, { id: "zero" }, { id: "future" }],
    },
  ];
  const events = [
    event("REVIEW_COMPLETED", "midnight", start),
    event("REVIEW_COMPLETED", "nextMidnight", end),
    event("REVIEW_COMPLETED", "zero", now),
    event("REVIEW_COMPLETED", "future", start),
  ];

  assert.equal(countReviewedToday(decks, progress, events, now), 1);
});

test("déduplication : une question partagée par deux decks ne compte qu'une fois", () => {
  const now = new Date(2026, 4, 12, 15, 30, 0).getTime();
  const morning = new Date(2026, 4, 12, 8, 0, 0).getTime();
  const decks = [
    { id: "deck-a", questions: [{ id: "shared" }, { id: "a1" }] },
    { id: "deck-b", questions: [{ id: "shared" }, { id: "b1" }] },
  ];
  const progress = {
    "deck-a": { seen: { shared: { lastReview: morning, repetitions: 2 } } },
    "deck-b": {
      seen: {
        shared: { lastReview: morning, repetitions: 2 },
        b1: { lastReview: morning, repetitions: 2 },
      },
    },
  };
  const events = [
    event("REVIEW_COMPLETED", "shared", morning),
    event("REVIEW_COMPLETED", "b1", morning),
  ];

  // 2 cartes distinctes, pas 3 : `shared` est présente dans les deux decks.
  assert.equal(countReviewedToday(decks, progress, events, now), 2);
});
