import assert from "node:assert/strict";
import test from "node:test";
import { creditFicheRead, FICHE_READ_XP, type FicheReadState } from "./fiche-read.ts";

/**
 * Lot 13 (M1) — « fiche lue ». L'XP de lecture est une BOUCLE de progression :
 * la première lecture crédite, la relecture ne crédite jamais, et la date
 * journalisée est le jour civil local de l'action.
 */

const DAY_1 = new Date(2026, 11, 12, 10, 30).getTime(); // 12 déc. 2026, local
const DAY_2 = new Date(2026, 11, 13, 9, 0).getTime(); // 13 déc. 2026, local

function blankState(patch: Partial<FicheReadState> = {}): FicheReadState {
  return {
    xp: 0,
    streak: 0,
    lastActiveDay: "",
    weeklyXp: 0,
    weeklyKey: "",
    daily: { key: "", answered: 0, xp: 0 },
    fichesRead: {},
    ...patch,
  };
}

test("la première lecture crédite l'XP une fois et journalise le jour", () => {
  const result = creditFicheRead(blankState(), "paludisme", DAY_1);

  assert.equal(result.credited, true);
  assert.equal(result.xp, FICHE_READ_XP);
  assert.equal(result.next.xp, FICHE_READ_XP);
  assert.equal(result.next.fichesRead.paludisme, "2026-12-12");
  assert.equal(result.next.lastActiveDay, "2026-12-12");
  assert.equal(result.next.streak, 1);
  assert.equal(result.next.daily.key, "2026-12-12");
  assert.equal(result.next.daily.xp, FICHE_READ_XP);
  // Lire une fiche n'est PAS une question : le quota du jour reste intact.
  assert.equal(result.next.daily.answered, 0);
  assert.equal(result.next.weeklyXp, FICHE_READ_XP);
});

test("la relecture ne crédite plus rien et laisse l'état intact", () => {
  const first = creditFicheRead(blankState(), "paludisme", DAY_1);
  const second = creditFicheRead(first.next, "paludisme", DAY_2);

  assert.equal(second.credited, false);
  assert.equal(second.xp, 0);
  assert.deepEqual(second.next, first.next);
  assert.equal(second.next.xp, FICHE_READ_XP);
  assert.equal(second.next.fichesRead.paludisme, "2026-12-12");
  // Une relecture ne touche ni la série ni le compteur du jour de la veille.
  assert.equal(second.next.streak, 1);
  assert.equal(second.next.lastActiveDay, "2026-12-12");
});

test("deux fiches différentes créditent chacune, avec la bonne date", () => {
  const first = creditFicheRead(blankState(), "paludisme", DAY_1);
  const second = creditFicheRead(first.next, "tuberculose", DAY_2);

  assert.equal(second.credited, true);
  assert.equal(second.next.xp, FICHE_READ_XP * 2);
  assert.equal(second.next.fichesRead.paludisme, "2026-12-12");
  assert.equal(second.next.fichesRead.tuberculose, "2026-12-13");
  // Activité le lendemain : la série s'allonge, le compteur du jour repart.
  assert.equal(second.next.streak, 2);
  assert.equal(second.next.daily.key, "2026-12-13");
  assert.equal(second.next.daily.xp, FICHE_READ_XP);
  assert.equal(second.next.daily.answered, 0);
});

test("un slug vide, ou un montant invalide, ne crédite jamais à tort", () => {
  const empty = creditFicheRead(blankState(), "   ", DAY_1);
  assert.equal(empty.credited, false);
  assert.equal(empty.xp, 0);
  assert.deepEqual(empty.next, blankState());

  const fallback = creditFicheRead(blankState(), "asma", DAY_1, Number.NaN);
  assert.equal(fallback.credited, true);
  assert.equal(fallback.xp, FICHE_READ_XP);

  const zero = creditFicheRead(blankState(), "asma", DAY_1, -4);
  assert.equal(zero.credited, true);
  assert.equal(zero.xp, 0);
  assert.equal(zero.next.xp, 0);
  assert.equal(zero.next.fichesRead.asma, "2026-12-12");
});

test("la lecture d'une fiche propage l'historique quotidien d'XP (xpHistory)", () => {
  const first = creditFicheRead(blankState(), "paludisme", DAY_1);
  assert.equal(first.next.xpHistory?.["2026-12-12"], FICHE_READ_XP);

  const second = creditFicheRead(first.next, "tuberculose", DAY_2);
  assert.equal(second.next.xpHistory?.["2026-12-12"], FICHE_READ_XP);
  assert.equal(second.next.xpHistory?.["2026-12-13"], FICHE_READ_XP);

  // Une relecture ne crédite rien : l'historique reste identique.
  const reread = creditFicheRead(second.next, "paludisme", DAY_2);
  assert.equal(reread.credited, false);
  assert.deepEqual(reread.next.xpHistory, second.next.xpHistory);
});

test("le journal protège contre une deuxième lecture même le lendemain", () => {
  let state = blankState();
  for (const now of [DAY_1, DAY_2, DAY_1 + 86_400_000 * 5]) {
    const result = creditFicheRead(state, "eclampsie", now);
    state = result.next;
  }
  assert.deepEqual(Object.keys(state.fichesRead), ["eclampsie"]);
  assert.equal(state.xp, FICHE_READ_XP);
});
