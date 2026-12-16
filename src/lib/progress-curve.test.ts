import assert from "node:assert/strict";
import test from "node:test";
import { buildProgressSeries } from "./progress-curve.ts";
import { creditXp, dayKey, XP_HISTORY_MAX_DAYS, type XpCreditFields } from "../state/xp-credit.ts";

/**
 * E45 — « Courbe de progression » : agrégation pure de l'historique d'XP.
 * Le jour de référence est toujours explicite : aucun test ne dépend de l'horloge.
 */

const TODAY = "2026-12-12";

function blankCreditState(patch: Partial<XpCreditFields> = {}): XpCreditFields {
  return {
    xp: 0,
    daily: { key: "", answered: 0, xp: 0 },
    weeklyXp: 0,
    weeklyKey: "",
    lastActiveDay: "",
    streak: 0,
    xpHistory: {},
    ...patch,
  };
}

test("un historique vide donne une fenêtre de zéros, sans donnée inventée", () => {
  const series = buildProgressSeries({}, { today: TODAY, days: 7 });

  assert.equal(series.days, 7);
  assert.equal(series.points.length, 7);
  assert.equal(series.totalXp, 0);
  assert.equal(series.activeDays, 0);
  assert.equal(series.maxXp, 0);
  assert.equal(series.averageXp, 0);
  assert.ok(series.points.every((point) => point.xp === 0 && point.cumulative === 0));

  const absent = buildProgressSeries(undefined, { today: TODAY, days: 30 });
  assert.equal(absent.points.length, 30);
  assert.equal(absent.totalXp, 0);
});

test("les jours manquants valent 0 et le cumul est croissant", () => {
  const series = buildProgressSeries(
    { "2026-12-10": 20, "2026-12-12": 30 },
    { today: TODAY, days: 7 },
  );

  // Dates triées par ordre croissant, le dernier point est today.
  assert.deepEqual(
    series.points.map((point) => point.date),
    [
      "2026-12-06",
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
    ],
  );
  assert.deepEqual(
    series.points.map((point) => point.xp),
    [0, 0, 0, 0, 20, 0, 30],
  );
  assert.deepEqual(
    series.points.map((point) => point.cumulative),
    [0, 0, 0, 0, 20, 20, 50],
  );
  assert.equal(series.totalXp, 50);
  assert.equal(series.activeDays, 2);
  assert.equal(series.maxXp, 30);
  assert.equal(series.averageXp, 50 / 7);
  // Le cumul ne redescend jamais.
  for (let index = 1; index < series.points.length; index += 1) {
    assert.ok(series.points[index].cumulative >= series.points[index - 1].cumulative);
  }
});

test("la fenêtre 30 jours isole uniquement les 30 derniers jours", () => {
  const series = buildProgressSeries(
    {
      "2026-11-13": 100, // 29 jours avant TODAY : dans la fenêtre de 30
      "2026-11-11": 999, // 31 jours avant TODAY : hors fenêtre
      "2026-12-12": 5,
    },
    { today: TODAY, days: 30 },
  );

  assert.equal(series.points.length, 30);
  assert.equal(series.points[0].date, "2026-11-13");
  assert.equal(series.points[29].date, TODAY);
  assert.equal(series.points[0].xp, 100);
  assert.equal(series.points[29].cumulative, 105);
  assert.equal(series.totalXp, 105);
  assert.equal(series.activeDays, 2);
  assert.equal(series.maxXp, 100);
  assert.equal(series.averageXp, 105 / 30);
});

test("les valeurs invalides ou négatives sont traitées comme 0, jamais comme un gain", () => {
  const series = buildProgressSeries(
    {
      "2026-12-11": -40,
      "2026-12-12": Number.NaN,
      "not-a-day": 500,
    } as Record<string, number>,
    { today: TODAY, days: 7 },
  );

  assert.equal(series.totalXp, 0);
  assert.equal(series.activeDays, 0);
  assert.ok(series.points.every((point) => point.xp === 0));
});

test("la fenêtre est bornée et un jour invalide reste déterministe, sans horloge", () => {
  const clamped = buildProgressSeries({}, { today: TODAY, days: 0 });
  assert.equal(clamped.points.length, 1);
  assert.equal(clamped.points[0].date, TODAY);

  const huge = buildProgressSeries({}, { today: TODAY, days: 10_000 });
  assert.equal(huge.points.length, 365);

  // `today` est OBLIGATOIRE : une valeur invalide reste ancrée sur cette
  // valeur (aucun repli sur le jour courant), donc aucun test ne dépend de
  // l'horloge.
  const invalid = buildProgressSeries({}, { today: "invalide", days: 7 });
  assert.equal(invalid.points.length, 7);
  assert.ok(invalid.points.every((point) => point.date === "invalide"));
  assert.equal(invalid.totalXp, 0);
});

test("le crédit d'XP alimente l'historique du jour et cumule les gains successifs", () => {
  const day = new Date(2026, 11, 12, 10, 0).getTime();
  const first = creditXp(blankCreditState(), 12, { questions: 1 }, day);
  const second = creditXp(first, 8, { questions: 0 }, day);

  assert.equal(first.xpHistory["2026-12-12"], 12);
  assert.equal(second.xpHistory["2026-12-12"], 20);

  const series = buildProgressSeries(second.xpHistory, { today: "2026-12-12", days: 7 });
  assert.equal(series.totalXp, 20);
  assert.equal(series.points[6].xp, 20);
  assert.equal(series.points[6].cumulative, 20);
});

test("la borne de purge est calendaire : un historique clairsemé perd le gain vieux de 400 jours", () => {
  // Seulement 4 entrées (< plafond de 180) : un simple plafond d'entrées ne
  // purgerait rien. La borne en JOURS doit rejeter la clé de plus de 180 jours.
  const sparse = blankCreditState({
    xpHistory: {
      "2025-11-07": 10, // 400 jours avant TODAY
      "2026-06-15": 7, // 180 jours avant TODAY : strictement avant le seuil
      "2026-06-16": 5, // 179 jours avant TODAY : dans la fenêtre
      "2026-12-11": 3, // veille
    },
  });
  const day = new Date(2026, 11, 12, 10, 0).getTime(); // 12 déc. 2026, local
  const credited = creditXp(sparse, 4, { questions: 1 }, day);

  assert.deepEqual(credited.xpHistory, {
    "2026-06-16": 5,
    "2026-12-11": 3,
    "2026-12-12": 4,
  });
  const creditedHistory: Record<string, number> = credited.xpHistory;
  assert.equal(creditedHistory["2025-11-07"], undefined);
  assert.equal(creditedHistory["2026-06-15"], undefined);
  // Les jours récents (<= 180 jours) sont intacts.
  assert.equal(creditedHistory["2026-06-16"], 5);
  assert.equal(creditedHistory["2026-12-12"], 4);
});

test("l'historique est borné aux 180 derniers jours, purge déterministe des plus anciens", () => {
  let state = blankCreditState();
  const start = new Date(2026, 0, 1, 10, 0).getTime();
  for (let offset = 0; offset < XP_HISTORY_MAX_DAYS + 20; offset += 1) {
    state = creditXp(state, 5, { questions: 1 }, start + offset * 86_400_000);
  }

  const keys = Object.keys(state.xpHistory ?? {}).sort();
  assert.equal(keys.length, XP_HISTORY_MAX_DAYS);
  assert.equal(keys[0], dayKey(start + 20 * 86_400_000));
  assert.equal(keys[keys.length - 1], dayKey(start + (XP_HISTORY_MAX_DAYS + 19) * 86_400_000));
  // Les 20 jours les plus anciens ont été purgés, les autres sont intacts.
  assert.equal(state.xpHistory?.[dayKey(start)], undefined);
  assert.equal(state.xpHistory?.[dayKey(start + 19 * 86_400_000)], undefined);
  assert.equal(state.xpHistory?.[dayKey(start + 20 * 86_400_000)], 5);
});
