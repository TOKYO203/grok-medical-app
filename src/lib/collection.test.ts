import assert from "node:assert/strict";
import test from "node:test";
import {
  COLLECTION_MILESTONES,
  collectionMilestones,
  collectionStats,
  readFichesList,
  slugToTitle,
} from "./collection.ts";

/**
 * Lot 15 — « Ma collection ». Le journal `fichesRead` est la seule source : les
 * tests fixent `now` pour verrouiller les fenêtres de semaine et de mois (jours
 * civils locaux), et vérifient qu'aucune date illisible n'est comptée.
 */

/** Minuit/midi LOCAUX — jamais `Date.UTC`, les fenêtres sont locales. */
function at(y: number, m: number, d: number, h = 12, min = 0): number {
  return new Date(y, m - 1, d, h, min).getTime();
}

test("un journal vide donne trois compteurs à zéro et aucune première lecture", () => {
  assert.deepEqual(collectionStats({}, at(2026, 12, 13)), {
    total: 0,
    thisWeek: 0,
    thisMonth: 0,
    firstReadAt: null,
  });
});

test("les dates illisibles sont ignorées, les autres comptées", () => {
  const log = {
    paludisme: "2026-12-01",
    asthme: "2026-12-10",
    "etat-de-choc": "2026-11-30",
    "jour-impossible": "2026-02-30",
    "mois-impossible": "2026-13-01",
    texte: "hier",
    vide: "",
  };

  // Dimanche 13 décembre 2026 : semaine du lundi 7, mois de décembre.
  const stats = collectionStats(log, at(2026, 12, 13));
  assert.equal(stats.total, 3);
  assert.equal(stats.thisWeek, 1); // 10 déc. seulement
  assert.equal(stats.thisMonth, 2); // 1er et 10 déc.
  assert.equal(stats.firstReadAt, "2026-11-30");
});

test("la semaine bascule à minuit entre dimanche et lundi", () => {
  const sundayRead = { eclampsie: "2026-12-13" };

  // Dimanche 13 déc. 23:59 — la lecture du jour est dans la semaine.
  assert.equal(collectionStats(sundayRead, at(2026, 12, 13, 23, 59)).thisWeek, 1);
  // Lundi 14 déc. 00:01 — la même lecture appartient à la semaine passée.
  assert.equal(collectionStats(sundayRead, at(2026, 12, 14, 0, 1)).thisWeek, 0);

  const mondayRead = { tuberculose: "2026-12-07" };
  assert.equal(collectionStats(mondayRead, at(2026, 12, 13)).thisWeek, 1);
  assert.equal(collectionStats(mondayRead, at(2026, 12, 14)).thisWeek, 0);
});

test("le mois bascule à minuit, la semaine peut continuer", () => {
  const endOfNovember = { ascite: "2026-11-30", "etat-de-choc": "2026-11-29" };

  // Mardi 1er décembre 2026 : le 30 nov. appartient encore à la semaine
  // commencée le lundi 30 novembre, mais plus au mois courant.
  const stats = collectionStats(endOfNovember, at(2026, 12, 1, 0, 5));
  assert.equal(stats.total, 2);
  assert.equal(stats.thisWeek, 1);
  assert.equal(stats.thisMonth, 0);
  assert.equal(stats.firstReadAt, "2026-11-29");
});

test("une lecture datée dans le futur reste au total, hors fenêtres", () => {
  const stats = collectionStats(
    { futur: "2026-12-20", passe: "2026-12-12" },
    at(2026, 12, 12),
  );
  assert.equal(stats.total, 2);
  assert.equal(stats.thisWeek, 1);
  assert.equal(stats.thisMonth, 1);
});

test("un now invalide ne fabrique pas de fenêtre", () => {
  assert.deepEqual(collectionStats({ eclampsie: "2026-12-13" }, Number.NaN), {
    total: 1,
    thisWeek: 0,
    thisMonth: 0,
    firstReadAt: "2026-12-13",
  });
});

test("les jalons 1/5/10/25/50 sont atteints puis restants, dans l'ordre", () => {
  assert.deepEqual(
    collectionMilestones(0).map((milestone) => [milestone.target, milestone.reached]),
    [
      [1, false],
      [5, false],
      [10, false],
      [25, false],
      [50, false],
    ],
  );
  assert.equal(collectionMilestones(0)[0].remaining, 1);

  const five = collectionMilestones(5);
  assert.deepEqual(
    five.map((milestone) => milestone.reached),
    [true, true, false, false, false],
  );
  assert.deepEqual(
    five.map((milestone) => milestone.remaining),
    [0, 0, 5, 20, 45],
  );

  const beyond = collectionMilestones(137);
  assert.ok(beyond.every((milestone) => milestone.reached));
  assert.deepEqual(
    beyond.map((milestone) => milestone.remaining),
    [0, 0, 0, 0, 0],
  );
  assert.deepEqual(
    COLLECTION_MILESTONES,
    [1, 5, 10, 25, 50],
  );
});

test("un total invalide est ramené à zéro, la liste des jalons reste entière", () => {
  for (const total of [-3, Number.NaN, Number.POSITIVE_INFINITY]) {
    const milestones = collectionMilestones(total);
    assert.equal(milestones.length, COLLECTION_MILESTONES.length);
    assert.ok(milestones.every((milestone) => !milestone.reached));
    assert.equal(milestones[0].remaining, 1);
  }
});

test("readFichesList trie par date décroissante puis slug, sans muter le journal", () => {
  const log = {
    b: "2026-12-12",
    a: "2026-12-13",
    c: "2026-12-12",
    casse: "2026-02-30",
    texte: "pas-une-date",
  };
  const snapshot = { ...log };

  const list = readFichesList(log);
  assert.deepEqual(list, [
    { slug: "a", date: "2026-12-13" },
    { slug: "b", date: "2026-12-12" },
    { slug: "c", date: "2026-12-12" },
  ]);
  // Aucune mutation de l'entrée, et un tableau neuf à chaque appel.
  assert.deepEqual(log, snapshot);
  assert.notEqual(list, log);
  assert.deepEqual(readFichesList(log), list);
});

test("un slug vide ne crée pas de ligne", () => {
  assert.deepEqual(readFichesList({ "   ": "2026-12-13" }), []);
});

test("slugToTitle rend un titre lisible, accents compris", () => {
  assert.equal(slugToTitle("eclampsie"), "Éclampsie");
  assert.equal(slugToTitle("etat-de-choc"), "État de choc");
  assert.equal(slugToTitle("fievres-typhoides"), "Fièvres typhoïdes");
  assert.equal(slugToTitle("insuff-renale-chronique"), "Insuffisance rénale chronique");
  assert.equal(slugToTitle("oedemes-mi"), "Œdèmes membres inférieurs");
  assert.equal(slugToTitle("detresse-resp-nouveau-ne"), "Détresse respiratoire nouveau-né");
  assert.equal(slugToTitle("diabete-type-2"), "Diabète type 2");
  assert.equal(slugToTitle("hta-essentielle"), "HTA essentielle");
  // Identifiant de démarche : sigle conservé, suffixe numérique retiré.
  assert.equal(slugToTitle("DX-THORAX-001"), "DX Thorax");
  assert.equal(slugToTitle(""), "");
  assert.equal(slugToTitle("   "), "");
});
