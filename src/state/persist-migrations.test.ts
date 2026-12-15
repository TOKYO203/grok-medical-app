import assert from "node:assert/strict";
import test from "node:test";
import {
  migrateOptimusPersistedState,
  OPTIMUS_PERSIST_VERSION,
} from "./persist-migrations.ts";
import { pruneXpHistory } from "./xp-credit.ts";

test("legacy unversioned Optimus state keeps XP, progress and learner profile", () => {
  const legacy = {
    profile: {
      displayName: "Aina",
      optimusId: "OM-ABC123",
      deviceId: "device-1",
      tier: "free",
      studyYear: 4,
      country: "Madagascar",
      faculty: "FM Antananarivo",
      goal: "edn",
      prioritySubjects: ["Cardiologie"],
      avatar: "stethoscope",
      cover: "hautes-terres",
      coverDataUrl: null,
      onboarded: true,
    },
    xp: 2450,
    streak: 8,
    lastActiveDay: "2026-09-14",
    weeklyXp: 520,
    weeklyKey: "2026-W38",
    daily: { key: "2026-09-15", answered: 12, xp: 180 },
    progress: {
      cardio: {
        seen: {
          q1: { repetitions: 3, correct: 2, wrong: 1 },
        },
        completedLessons: [0, 1],
      },
    },
    importedDecks: [],
    entitlements: [],
    licenseReceipts: [],
    badges: ["streak7"],
    casesCompleted: ["case-1"],
    diagnosticsCompleted: ["diag-1"],
    reviewsSucceeded: 9,
    syncQueue: [],
    contacts: [],
    purchases: [],
  };

  const migrated = migrateOptimusPersistedState(legacy, 0);
  assert.equal(OPTIMUS_PERSIST_VERSION, 5);
  assert.equal(migrated.xp, 2450);
  assert.equal(migrated.streak, 8);
  assert.equal(migrated.studyMs, 0);
  assert.deepEqual(migrated.progress, legacy.progress);
  assert.deepEqual(migrated.badges, ["streak7"]);
  assert.deepEqual(migrated.casesCompleted, ["case-1"]);

  const profile = migrated.profile as Record<string, unknown>;
  assert.equal(profile.displayName, "Aina");
  assert.equal(profile.studyYear, 4);
  assert.equal(profile.studyLevel, 4);
});

test("v3 renames the legacy 'Invité' placeholder to 'Nouveau' without touching real names", () => {
  // Install venant de la v2 : le profil non connecté s'appelait « Invité ».
  const v2Guest = migrateOptimusPersistedState(
    { profile: { displayName: "Invité", studyYear: 3, studyLevel: 3 } },
    2,
  );
  assert.equal((v2Guest.profile as Record<string, unknown>).displayName, "Nouveau");

  // Un vrai prénom n'est jamais réécrit.
  const v2Named = migrateOptimusPersistedState(
    { profile: { displayName: "Aina", studyYear: 3, studyLevel: 3 } },
    2,
  );
  assert.equal((v2Named.profile as Record<string, unknown>).displayName, "Aina");

  // Déjà en v3 : la migration ne rejoue pas (un apprenant peut se renommer « Invité »).
  const v3Kept = migrateOptimusPersistedState(
    { profile: { displayName: "Invité", studyYear: 3, studyLevel: 3 } },
    3,
  );
  assert.equal((v3Kept.profile as Record<string, unknown>).displayName, "Invité");
});

test("malformed persisted fields are repaired instead of poisoning hydration", () => {
  const migrated = migrateOptimusPersistedState(
    {
      profile: { displayName: "Test", studyYear: Number.NaN },
      xp: Number.NaN,
      streak: "broken",
      daily: "broken",
      progress: [],
      badges: "broken",
      importedDecks: null,
    },
    0,
  );

  assert.equal(migrated.xp, 0);
  assert.equal(migrated.streak, 0);
  assert.deepEqual(migrated.daily, { key: "", answered: 0, xp: 0 });
  assert.deepEqual(migrated.progress, {});
  assert.deepEqual(migrated.badges, []);
  assert.deepEqual(migrated.importedDecks, []);

  const profile = migrated.profile as Record<string, unknown>;
  assert.equal(profile.displayName, "Test");
  assert.equal(profile.studyYear, 5);
  assert.equal(profile.studyLevel, 5);
});

test("already current data is preserved while unsafe collection shapes are normalized", () => {
  const current = {
    profile: { displayName: "Miora", studyYear: 0, studyLevel: "senior" },
    xp: 99,
    studyMs: 123456,
    progress: { neuro: { seen: {}, completedLessons: [] } },
    badges: [],
    importedDecks: [],
    entitlements: [],
    licenseReceipts: [],
    casesCompleted: [],
    diagnosticsCompleted: [],
    syncQueue: [],
    contacts: [],
    purchases: [],
  };

  const migrated = migrateOptimusPersistedState(current, OPTIMUS_PERSIST_VERSION);
  assert.equal(migrated.xp, 99);
  assert.equal(migrated.studyMs, 123456);
  assert.deepEqual(migrated.progress, current.progress);
  assert.equal((migrated.profile as Record<string, unknown>).studyLevel, "senior");
});

test("v5 preserves clinical case sessions and hypothesis history", () => {  // Install venant de la v4 : sessions de reprise et historique d'hypothèses.
  const v4 = {
    caseSessions: {
      "CARDIO-FA-001": {
        caseId: "CARDIO-FA-001",
        cursor: 3,
        correct: 1,
        asked: 2,
        hypothesis: "Fibrillation atriale",
        confidence: "sure",
        committed: false,
        updatedAt: 1234,
      },
    },
    caseHypotheses: [
      { caseId: "CARDIO-FA-001", hypothesis: "Fibrillation atriale", confidence: "sure", createdAt: 4567 },
    ],
  };

  const migrated = migrateOptimusPersistedState(v4, 4);
  assert.deepEqual(migrated.caseSessions, v4.caseSessions);
  assert.deepEqual(migrated.caseHypotheses, v4.caseHypotheses);

  // Formes invalides : normalisées, jamais crues sur parole (le store
  // revalide ensuite champ par champ via restoreCaseSessions/...Hypotheses).
  const repaired = migrateOptimusPersistedState(
    { caseSessions: [], caseHypotheses: "broken" },
    4,
  );
  assert.deepEqual(repaired.caseSessions, {});
  assert.deepEqual(repaired.caseHypotheses, []);
});

test("lot 13 — le journal des fiches lues survit à la migration, les formes invalides sont réparées", () => {
  // Install antérieure (v5) : le champ n'existe pas encore → défaut vide.
  const beforeFeature = migrateOptimusPersistedState({ xp: 42 }, 5);
  assert.deepEqual(beforeFeature.fichesRead, {});

  // Install courante : le journal est conservé tel quel (revalidé par le store).
  const current = migrateOptimusPersistedState(
    { fichesRead: { paludisme: "2026-12-12", tuberculose: "2026-12-13" } },
    OPTIMUS_PERSIST_VERSION,
  );
  assert.deepEqual(current.fichesRead, {
    paludisme: "2026-12-12",
    tuberculose: "2026-12-13",
  });

  // Forme invalide (tableau) : remplacée par un journal vide, jamais crue.
  const repaired = migrateOptimusPersistedState({ fichesRead: ["paludisme"] }, 5);
  assert.deepEqual(repaired.fichesRead, {});
});

test("E45 — l'historique quotidien d'XP absent retombe sur {}, présent est conservé, forme invalide réparée", () => {
  // Installation antérieure (v5) : le champ `xpHistory` n'existe pas encore.
  const beforeFeature = migrateOptimusPersistedState({ xp: 42 }, OPTIMUS_PERSIST_VERSION);
  assert.deepEqual(beforeFeature.xpHistory, {});

  // Install courante : l'historique est conservé tel quel (revalidé par le store).
  const kept = migrateOptimusPersistedState(
    { xpHistory: { "2026-12-11": 20, "2026-12-12": 35 } },
    OPTIMUS_PERSIST_VERSION,
  );
  assert.deepEqual(kept.xpHistory, { "2026-12-11": 20, "2026-12-12": 35 });

  // Forme invalide (tableau, chaîne, null) : remplacée par un historique vide.
  for (const broken of [[1, 2], "broken", null]) {
    const repaired = migrateOptimusPersistedState(
      { xpHistory: broken },
      OPTIMUS_PERSIST_VERSION,
    );
    assert.deepEqual(repaired.xpHistory, {});
  }

  // Paires invalides dans un objet : la migration conserve la forme (revalidée
  // après hydration par `restoreXpHistory`, qui délègue à `pruneXpHistory`),
  // et cette revalidation rejette bien clé hors format et valeur négative.
  const invalidPairs = migrateOptimusPersistedState(
    { xpHistory: { "bad-key": 5, "2026-12-12": -1 } },
    OPTIMUS_PERSIST_VERSION,
  );
  assert.deepEqual(invalidPairs.xpHistory, { "bad-key": 5, "2026-12-12": -1 });
  assert.deepEqual(
    pruneXpHistory(invalidPairs.xpHistory as Record<string, number>),
    {},
  );
  // Seules les paires valides survivent à la revalidation.
  assert.deepEqual(
    pruneXpHistory({
      "bad-key": 5,
      "2026-12-12": -1,
      "2026-12-11": 20,
      "2026-12-10": Number.NaN,
    }),
    { "2026-12-11": 20 },
  );
});

test("dailyChallenge absent retombe sur le défaut, présent est conservé — sans bump de version", () => {
  // Aucune migration de version n'est nécessaire : `mergePersistedState`
  // complète les champs manquants depuis les défauts de l'état courant.
  // Installation antérieure au Lot 14 : le champ `dailyChallenge` n'existe pas.
  const absent = migrateOptimusPersistedState({ xp: 120 }, OPTIMUS_PERSIST_VERSION);
  assert.deepEqual(absent.dailyChallenge, { lastPlayed: null, bestScore: 0 });
  assert.equal(absent.xp, 120);

  // Champ présent : conservé tel quel (même numéro de version, pas de bump).
  const kept = migrateOptimusPersistedState(
    { dailyChallenge: { lastPlayed: "2026-12-12", bestScore: 4 } },
    OPTIMUS_PERSIST_VERSION,
  );
  assert.deepEqual(kept.dailyChallenge, { lastPlayed: "2026-12-12", bestScore: 4 });

  // Formes invalides : réparées, jamais crues sur parole (le store revalide
  // ensuite via normalizeDailyChallenge).
  const repaired = migrateOptimusPersistedState(
    { dailyChallenge: { lastPlayed: 42, bestScore: "broken" } },
    OPTIMUS_PERSIST_VERSION,
  );
  assert.deepEqual(repaired.dailyChallenge, { lastPlayed: null, bestScore: 0 });

  const clamped = migrateOptimusPersistedState(
    { dailyChallenge: { lastPlayed: "2026-12-12", bestScore: -3.4 } },
    OPTIMUS_PERSIST_VERSION,
  );
  assert.deepEqual(clamped.dailyChallenge, { lastPlayed: "2026-12-12", bestScore: 0 });
});
