import assert from "node:assert/strict";
import test from "node:test";
import {
  aggregateAuditEvents,
  analyzeAudit,
  buildAuditReport,
  compareAuditWindows,
  detectAuditAnomalies,
  filterAuditEvents,
  normalizeAuditRecords,
} from "./audit-aggregator.ts";

const T = Date.parse("2026-11-30T10:00:00.000Z");

function iso(offsetMs = 0): string {
  return new Date(T + offsetMs).toISOString();
}

function raw(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { ts: iso(0), tool: "medical_content_validate", verdict: "PASS", ...overrides };
}

function codes(records: readonly unknown[]): string[] {
  return normalizeAuditRecords(records).errors.map((error) => error.code);
}

test("un journal vide s'agrège sans erreur", () => {
  const analysis = analyzeAudit([]);
  assert.equal(analysis.aggregate.total, 0);
  assert.equal(analysis.aggregate.refusedOrFailedRate, 0);
  assert.equal(analysis.report.indicators.total, 0);
  assert.match(analysis.report.summary, /^0 événement/);
});

test("les lignes non objets sont signalées, jamais converties", () => {
  const result = normalizeAuditRecords([null, "texte", 42, [], {}]);
  assert.equal(result.events.length, 0);
  assert.deepEqual(result.errors.map((error) => error.code).sort(), [
    "INVALID_RECORD",
    "INVALID_RECORD",
    "INVALID_RECORD",
    "INVALID_RECORD",
    "TOOL_MISSING",
  ]);
});

test("un outil manquant est signalé", () => {
  const result = normalizeAuditRecords([{ ts: iso(0), verdict: "PASS" }]);
  assert.deepEqual(result.errors.map((error) => error.code), ["TOOL_MISSING"]);
});

test("un horodatage absent est signalé mais l'événement reste comptable", () => {
  const result = normalizeAuditRecords([raw({ ts: undefined })]);
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0]?.ts, null);
  assert.deepEqual(result.errors.map((error) => error.code), ["MISSING_TIMESTAMP"]);
});

test("un horodatage illisible est refusé", () => {
  assert.deepEqual(codes([raw({ ts: "pas-une-date" })]), ["INVALID_TIMESTAMP"]);
});

test("une empreinte non hexadécimale est écartée et signalée", () => {
  const result = normalizeAuditRecords([raw({ hash: "zzz" })]);
  assert.equal(result.errors[0]?.code, "INVALID_HASH");
  assert.equal(result.events[0]?.hash, null);
});

test("compteurs par outil", () => {
  const analysis = analyzeAudit([
    raw({ tool: "medical_content_validate" }),
    raw({ tool: "medical_content_validate" }),
    raw({ tool: "medical_dev_run", verdict: "PASS" }),
  ]);
  assert.deepEqual(analysis.report.byTool, { medical_content_validate: 2, medical_dev_run: 1 });
});

test("le verdict retombe sur `status` (runner Dev) et compte comme échec", () => {
  const analysis = analyzeAudit([raw({ verdict: undefined, status: "FAIL" })]);
  assert.deepEqual(analysis.report.byVerdict, { FAIL: 1 });
  assert.equal(analysis.aggregate.refusedOrFailed, 1);
  assert.equal(analysis.aggregate.refusedOrFailedRate, 1);
});

test("compteurs par mission (sessionId comme corrélation)", () => {
  const analysis = analyzeAudit([
    raw({ sessionId: "s1" }),
    raw({ sessionId: "s1" }),
    raw({ sessionId: "s2" }),
  ]);
  assert.deepEqual(analysis.report.byMission, { s1: 2, s2: 1 });
});

test("répartition horaire", () => {
  const analysis = analyzeAudit([raw({ ts: iso(0) }), raw({ ts: iso(1_000) }), raw({ ts: iso(3_600_000) })]);
  assert.equal(analysis.aggregate.byHour.length, 2);
  assert.deepEqual(analysis.aggregate.byHour.map((bucket) => bucket.count), [2, 1]);
});

test("filtre temporel : from inclus, to exclu", () => {
  const analysis = analyzeAudit(
    [raw({ ts: iso(0) }), raw({ ts: iso(1) }), raw({ ts: iso(3_600_000) })],
    { filter: { from: T, to: T + 3_600_000 } },
  );
  assert.equal(analysis.aggregate.total, 2);
});

test("filtres par outil et par verdict", () => {
  const result = normalizeAuditRecords([
    raw({ tool: "a", verdict: "PASS" }),
    raw({ tool: "b", verdict: "BLOCK" }),
    raw({ tool: "a", verdict: "BLOCK" }),
  ]);
  const filtered = filterAuditEvents(result.events, { tools: ["a"], verdicts: ["BLOCK"] });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0]?.tool, "a");
});

test("le taux de refus/échecs est calculé sur les événements retenus", () => {
  const analysis = analyzeAudit([
    raw({ verdict: "PASS" }),
    raw({ verdict: "BLOCK" }),
    raw({ verdict: "PASS" }),
    raw({ verdict: "PASS" }),
  ]);
  assert.equal(analysis.aggregate.refusedOrFailed, 1);
  assert.equal(analysis.aggregate.refusedOrFailedRate, 0.25);
});

test("les doublons stricts sont détectés", () => {
  const event = raw({ hash: "a".repeat(64) });
  const analysis = analyzeAudit([event, event]);
  const duplicates = analysis.anomalies.filter((anomaly) => anomaly.type === "duplicates");
  assert.equal(duplicates.length, 1);
  assert.deepEqual(duplicates[0]?.indices, [0, 1]);
  assert.equal(duplicates[0]?.confirmedIncident, false);
});

test("une rafale horaire est détectée", () => {
  const records = [
    ...Array.from({ length: 8 }, (_, index) => raw({ ts: iso(index * 1_000) })),
    raw({ ts: iso(3_600_000) }),
    raw({ ts: iso(7_200_000) }),
  ];
  const analysis = analyzeAudit(records);
  const burst = analysis.anomalies.find((anomaly) => anomaly.type === "burst");
  assert.ok(burst !== undefined);
  assert.equal(burst.confidence, "low"); // moins de 20 événements
});

test("des données normales ne produisent aucune anomalie", () => {
  const records = [
    raw({ ts: iso(0), hash: "1".repeat(64) }),
    raw({ ts: iso(1_000), hash: "2".repeat(64) }),
    raw({ ts: iso(3_600_000), hash: "3".repeat(64) }),
    raw({ ts: iso(3_601_000), hash: "4".repeat(64) }),
    raw({ ts: iso(7_200_000), hash: "5".repeat(64) }),
    raw({ ts: iso(7_201_000), hash: "6".repeat(64) }),
  ];
  const analysis = analyzeAudit(records);
  assert.deepEqual(analysis.anomalies, []);
});

test("des échecs répétés déclenchent une anomalie", () => {
  const records = Array.from({ length: 10 }, (_, index) =>
    raw({ ts: iso(index * 1_000), verdict: index % 3 === 0 ? "FAIL" : "PASS" }),
  );
  const analysis = analyzeAudit(records);
  const repeated = analysis.anomalies.find((anomaly) => anomaly.type === "repeated_failures");
  assert.ok(repeated !== undefined);
  assert.equal(repeated.confirmedIncident, false);
  assert.ok(repeated.indices.length >= 3);
});

test("des verdicts de refus répétés sont signalés comme anomalie", () => {
  const analysis = analyzeAudit([raw({ verdict: "FORBIDDEN" }), raw({ verdict: "DENIED" })]);
  const refusals = analysis.anomalies.find((anomaly) => anomaly.type === "permission_refusals");
  assert.ok(refusals !== undefined);
  assert.match(refusals.explanation, /guard/);
});

test("les horodatages invalides produisent une anomalie de données", () => {
  const analysis = analyzeAudit([raw({ ts: "bad" }), raw({ ts: iso(0) })]);
  const timestamps = analysis.anomalies.find((anomaly) => anomaly.type === "invalid_timestamps");
  assert.ok(timestamps !== undefined);
  assert.deepEqual(timestamps.indices, [0]);
  assert.equal(timestamps.confidence, "high");
});

test("la comparaison de deux fenêtres calcule les deltas", () => {
  const events = normalizeAuditRecords([
    raw({ ts: iso(0) }),
    raw({ ts: iso(3_600_000) }),
    raw({ ts: iso(3_601_000) }),
    raw({ ts: iso(3_602_000) }),
  ]).events;
  const comparison = compareAuditWindows(events, { from: T, to: T + 3_600_000 }, {
    from: T + 3_600_000,
    to: T + 7_200_000,
  });
  assert.equal(comparison.before.total, 1);
  assert.equal(comparison.after.total, 3);
  assert.equal(comparison.deltas.total, 2);
  assert.equal(comparison.changeRate, 2);
});

test("le rapport complet expose résumé, erreurs, limites et recommandations", () => {
  const analysis = analyzeAudit([raw({ file: "x.json", actor: "agent", hash: "a".repeat(64) })], {
    generatedAt: 42,
  });
  const report = analysis.report;
  assert.equal(report.generatedAt, 42);
  assert.equal(report.indicators.total, 1);
  assert.deepEqual(report.dataErrors, []);
  assert.ok(report.recommendations.length > 0);
  assert.ok(report.limitations.some((line) => line.includes("chaîne signée")));
  assert.ok(report.limitations.some((line) => line.includes("séquence")));
  assert.match(report.summary, /1 événement/);
});

test("l'analyse est déterministe", () => {
  const records = [raw({ hash: "a".repeat(64) }), raw({ verdict: "FAIL" })];
  const first = analyzeAudit(records, { generatedAt: 7 });
  const second = analyzeAudit(records, { generatedAt: 7 });
  assert.deepEqual(first, second);
});

test("les bornes temporelles et l'absence d'horodatage sont cohérentes", () => {
  const result = normalizeAuditRecords([raw({ ts: undefined }), raw({ ts: iso(0) })]);
  const filtered = filterAuditEvents(result.events, { from: T, to: T + 1 });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0]?.ts, T);
});

test("un hash seul ne déclenche aucune anomalie d'intégrité", () => {
  const analysis = analyzeAudit([raw({ hash: "b".repeat(64) })]);
  assert.deepEqual(analysis.anomalies, []);
  assert.equal(
    analysis.report.limitations.some((line) => line.includes("ne prouve pas l'intégrité")),
    true,
  );
});

test("un rapport sans horloge n'invente pas de date", () => {
  const report = buildAuditReport(normalizeAuditRecords([raw()]), []);
  assert.equal(report.generatedAt, null);
  assert.equal(aggregateAuditEvents([]).total, 0);
  assert.equal(detectAuditAnomalies({ events: [], errors: [] }).length, 0);
});
