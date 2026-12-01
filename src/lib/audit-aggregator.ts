/**
 * Audit & Reporting Engine — agrégation pure des journaux `audit.jsonl`.
 *
 * Entrée : des enregistrements **déjà parsés** par une couche externe. Aucun
 * accès fichier, aucune horloge implicite, aucune API DSH.
 *
 * Schéma réellement observé (plugin @local/dsh-medical-studio) :
 *   { ts: ISO-8601, tool: string, actor?, verdict?, file?, hash?, counts?,
 *     codes?, status?, sessionId?, childId?, command?, scope?, ... }
 * `ts` est ajouté par `createAudit` ; il n'existe **aucun identifiant
 * d'événement, aucun numéro de séquence et aucune chaîne signée**. Un hash
 * d'enregistrement est une simple empreinte : il ne prouve pas l'intégrité du
 * journal. Les refus de permission du guard ne sont généralement pas audités.
 *
 * Les anomalies produites sont **statistiques** : `confirmedIncident: false`.
 */

export type AuditDataError = {
  index: number;
  code: string;
  message: string;
};

export type NormalizedAuditEvent = {
  /** Position dans l'entrée d'origine (pas un numéro de séquence du journal). */
  index: number;
  /** Date epoch en ms, ou null si absente/invalide. */
  ts: number | null;
  tool: string;
  /** `verdict`, sinon `status` (le runner Dev écrit `status`). */
  verdict: string | null;
  /** Type d'événement (`event`), si l'enregistrement en fournit un. */
  event: string | null;
  /** `missionId`, sinon `sessionId`, sinon `childId`. */
  correlationId: string | null;
  hash: string | null;
  actor: string | null;
  meta: {
    file?: string;
    scope?: string;
    command?: string;
    reviewStatus?: string;
  };
};

export type AuditNormalization = {
  events: NormalizedAuditEvent[];
  errors: AuditDataError[];
};

export type AuditFilter = {
  /** Bornes epoch ms : `from` inclus, `to` exclu. */
  from?: number;
  to?: number;
  tools?: string[];
  verdicts?: string[];
  correlationIds?: string[];
};

export type AuditWindow = { from: number; to: number };

export type AuditHourBucket = {
  hourStart: number;
  iso: string;
  count: number;
};

export type AuditAggregate = {
  total: number;
  byTool: Record<string, number>;
  byVerdict: Record<string, number>;
  byMission: Record<string, number>;
  byHour: AuditHourBucket[];
  refusedOrFailed: number;
  refusedOrFailedRate: number;
};

export type AnomalySeverity = "info" | "warning" | "high";
export type AnomalyConfidence = "low" | "medium" | "high";

export type AuditAnomaly = {
  type: "burst" | "repeated_failures" | "permission_refusals" | "invalid_timestamps" | "duplicates";
  severity: AnomalySeverity;
  confidence: AnomalyConfidence;
  /** Positions d'origine dans l'entrée. */
  indices: number[];
  explanation: string;
  /** Toujours false : une anomalie statistique n'est pas un incident confirmé. */
  confirmedIncident: false;
};

export type WindowComparison = {
  before: AuditAggregate;
  after: AuditAggregate;
  deltas: {
    total: number;
    refusedOrFailed: number;
    byTool: Record<string, number>;
  };
  /** (after.total − before.total) / before.total, ou null si before vide. */
  changeRate: number | null;
};

export type AuditReport = {
  summary: string;
  generatedAt: number | null;
  indicators: {
    total: number;
    validTimestamps: number;
    invalidRecords: number;
    refusedOrFailed: number;
    refusedOrFailedRate: number;
    window: { from: number | null; to: number | null };
  };
  byTool: Record<string, number>;
  byVerdict: Record<string, number>;
  byMission: Record<string, number>;
  byHour: AuditHourBucket[];
  suspects: AuditAnomaly[];
  dataErrors: AuditDataError[];
  recommendations: string[];
  limitations: string[];
};

export const FAILURE_VERDICTS: readonly string[] = [
  "FAIL",
  "BLOCK",
  "TIMEOUT",
  "ABORTED",
  "ERROR",
  "REFUSED",
  "FORBIDDEN",
  "DENIED",
];

const PERMISSION_PATTERN = /refus|denied|forbidden|permission|sandbox/i;
const HASH_PATTERN = /^[a-f0-9]{16,128}$/i;

const LIMITATIONS: readonly string[] = [
  "Aucun identifiant d'événement ni numéro de séquence dans le JSONL : les ruptures de séquence ne sont pas détectables.",
  "Aucune chaîne signée : un hash par enregistrement ne prouve pas l'intégrité du journal.",
  "Les refus de permission du guard sont rarement audités (le refus précède l'écriture du journal).",
  "Les anomalies sont statistiques, pas des incidents de sécurité confirmés.",
  "Les horodatages proviennent de l'hôte d'audit et ne sont pas signés.",
];

export function isFailureVerdict(verdict: string | null): boolean {
  return verdict !== null && FAILURE_VERDICTS.includes(verdict.trim().toUpperCase());
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function firstString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return null;
}

function bump(record: Record<string, number>, key: string): void {
  record[key] = (record[key] ?? 0) + 1;
}

/**
 * Normalise les enregistrements bruts. Les lignes inexploitables ne sont jamais
 * transformées en événements valides : elles produisent une erreur indexée.
 */
export function normalizeAuditRecords(records: readonly unknown[]): AuditNormalization {
  const events: NormalizedAuditEvent[] = [];
  const errors: AuditDataError[] = [];

  records.forEach((record, index) => {
    if (!isPlainObject(record)) {
      errors.push({ index, code: "INVALID_RECORD", message: "ligne d'audit non objet" });
      return;
    }

    const tool = firstString(record.tool);
    if (tool === null) {
      errors.push({ index, code: "TOOL_MISSING", message: "outil manquant ou invalide" });
      return;
    }

    let ts: number | null = null;
    const rawTs = record.ts;
    if (typeof rawTs === "string" && rawTs.trim() !== "") {
      const parsed = Date.parse(rawTs);
      if (Number.isFinite(parsed)) ts = parsed;
      else errors.push({ index, code: "INVALID_TIMESTAMP", message: `horodatage illisible: ${rawTs.slice(0, 40)}` });
    } else {
      errors.push({ index, code: "MISSING_TIMESTAMP", message: "horodatage absent" });
    }

    const verdict = firstString(record.verdict, record.status);
    const eventType = firstString(record.event);
    const correlationId = firstString(record.missionId, record.sessionId, record.childId);
    let hash = firstString(record.hash);
    if (hash !== null && !HASH_PATTERN.test(hash)) {
      errors.push({ index, code: "INVALID_HASH", message: "empreinte non hexadécimale" });
      hash = null;
    }

    const meta: NormalizedAuditEvent["meta"] = {};
    const file = firstString(record.file);
    const scope = firstString(record.scope);
    const command = firstString(record.command);
    const reviewStatus = firstString(record.reviewStatus);
    if (file !== null) meta.file = file;
    if (scope !== null) meta.scope = scope;
    if (command !== null) meta.command = command;
    if (reviewStatus !== null) meta.reviewStatus = reviewStatus;

    events.push({
      index,
      ts,
      tool,
      verdict,
      event: eventType,
      correlationId,
      hash,
      actor: firstString(record.actor),
      meta,
    });
  });

  return { events, errors };
}

export function filterAuditEvents(
  events: readonly NormalizedAuditEvent[],
  filter: AuditFilter = {},
): NormalizedAuditEvent[] {
  const tools = filter.tools === undefined ? null : new Set(filter.tools);
  const verdicts = filter.verdicts === undefined ? null : new Set(filter.verdicts);
  const ids = filter.correlationIds === undefined ? null : new Set(filter.correlationIds);

  return events.filter((event) => {
    if (tools !== null && !tools.has(event.tool)) return false;
    if (verdicts !== null && (event.verdict === null || !verdicts.has(event.verdict))) return false;
    if (ids !== null && (event.correlationId === null || !ids.has(event.correlationId))) return false;
    if (filter.from !== undefined && (event.ts === null || event.ts < filter.from)) return false;
    if (filter.to !== undefined && (event.ts === null || event.ts >= filter.to)) return false;
    return true;
  });
}

function sortedEntries(record: Record<string, number>): Array<[string, number]> {
  return Object.entries(record).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

export function aggregateAuditEvents(events: readonly NormalizedAuditEvent[]): AuditAggregate {
  const byTool: Record<string, number> = {};
  const byVerdict: Record<string, number> = {};
  const byMission: Record<string, number> = {};
  const hours = new Map<number, number>();
  let refusedOrFailed = 0;

  for (const event of events) {
    bump(byTool, event.tool);
    if (event.verdict !== null) bump(byVerdict, event.verdict);
    if (event.correlationId !== null) bump(byMission, event.correlationId);
    if (event.ts !== null) {
      const hourStart = Math.floor(event.ts / 3_600_000) * 3_600_000;
      hours.set(hourStart, (hours.get(hourStart) ?? 0) + 1);
    }
    if (isFailureVerdict(event.verdict)) refusedOrFailed += 1;
  }

  const byHour: AuditHourBucket[] = [...hours.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([hourStart, count]) => ({ hourStart, iso: new Date(hourStart).toISOString(), count }));

  return {
    total: events.length,
    byTool,
    byVerdict,
    byMission,
    byHour,
    refusedOrFailed,
    refusedOrFailedRate: events.length === 0 ? 0 : refusedOrFailed / events.length,
  };
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

function burstAnomaly(events: readonly NormalizedAuditEvent[]): AuditAnomaly | null {
  const hours = new Map<number, number[]>();
  for (const event of events) {
    if (event.ts === null) continue;
    const hourStart = Math.floor(event.ts / 3_600_000) * 3_600_000;
    const list = hours.get(hourStart) ?? [];
    list.push(event.index);
    hours.set(hourStart, list);
  }
  if (hours.size < 2) return null;
  const bucketSizes = [...hours.values()].map((list) => list.length);
  const peak = Math.max(...bucketSizes);
  const others = bucketSizes.filter((size) => size !== peak);
  const baseline = Math.max(1, median(others));
  if (peak < 6 || peak < baseline * 3) return null;
  const peakEntry = [...hours.entries()].find(([, list]) => list.length === peak);
  if (peakEntry === undefined) return null;
  const total = events.length;
  return {
    type: "burst",
    severity: "warning",
    confidence: total < 20 ? "low" : "medium",
    indices: peakEntry[1].slice(0, 20),
    explanation: `${peak} événements sur une heure, contre une base de ${baseline.toFixed(1)} : rafale possible (batch, test ou incident).`,
    confirmedIncident: false,
  };
}

function duplicateAnomalies(events: readonly NormalizedAuditEvent[]): AuditAnomaly[] {
  const groups = new Map<string, number[]>();
  for (const event of events) {
    if (event.hash === null && event.correlationId === null) continue;
    const key = [
      event.tool,
      event.event ?? "-",
      event.hash ?? "-",
      event.ts ?? "-",
      event.verdict ?? "-",
      event.correlationId ?? "-",
    ].join("|");
    const list = groups.get(key) ?? [];
    list.push(event.index);
    groups.set(key, list);
  }
  const anomalies: AuditAnomaly[] = [];
  for (const [, indices] of groups) {
    if (indices.length < 2) continue;
    anomalies.push({
      type: "duplicates",
      severity: "info",
      confidence: "low",
      indices: indices.slice(0, 20),
      explanation: `${indices.length} enregistrements identiques (outil, type d'événement, horodatage, verdict, empreinte) : double écriture ou rejeu possible.`,
      confirmedIncident: false,
    });
    if (anomalies.length >= 5) break;
  }
  return anomalies;
}

function repeatedFailures(events: readonly NormalizedAuditEvent[]): AuditAnomaly | null {
  const windowSize = 10;
  const failures = events.filter((event) => isFailureVerdict(event.verdict));
  if (failures.length < 3 || events.length < windowSize) return null;
  for (let start = 0; start + windowSize <= events.length; start += windowSize) {
    const slice = events.slice(start, start + windowSize);
    const failed = slice.filter((event) => isFailureVerdict(event.verdict));
    if (failed.length >= 3) {
      return {
        type: "repeated_failures",
        severity: "warning",
        confidence: failed.length >= 5 ? "medium" : "low",
        indices: failed.map((event) => event.index),
        explanation: `${failed.length} échecs consécutifs dans une fenêtre de ${windowSize} événements : vérifier l'outil concerné.`,
        confirmedIncident: false,
      };
    }
  }
  return null;
}

function permissionAnomaly(events: readonly NormalizedAuditEvent[]): AuditAnomaly | null {
  const refusals = events.filter(
    (event) => event.verdict !== null && PERMISSION_PATTERN.test(event.verdict),
  );
  if (refusals.length < 2) return null;
  return {
    type: "permission_refusals",
    severity: "warning",
    confidence: "low",
    indices: refusals.map((event) => event.index),
    explanation: `${refusals.length} verdicts évoquent un refus ou une permission : le JSONL ne consigne pas les refus du guard, vérifier côté hôte.`,
    confirmedIncident: false,
  };
}

function timestampAnomaly(normalization: AuditNormalization): AuditAnomaly | null {
  const invalid = normalization.errors.filter(
    (error) => error.code === "INVALID_TIMESTAMP" || error.code === "MISSING_TIMESTAMP",
  );
  if (invalid.length === 0) return null;
  return {
    type: "invalid_timestamps",
    severity: "warning",
    confidence: "high",
    indices: invalid.map((error) => error.index),
    explanation: `${invalid.length} événement(s) sans horodatage exploitable : exclure des analyses temporelles.`,
    confirmedIncident: false,
  };
}

/** Détecte les anomalies sur les événements (déjà filtrés si besoin). */
export function detectAuditAnomalies(
  normalization: AuditNormalization,
  filter: AuditFilter = {},
): AuditAnomaly[] {
  const events = filterAuditEvents(normalization.events, filter);
  const anomalies: AuditAnomaly[] = [];
  const timestamp = timestampAnomaly(normalization);
  if (timestamp !== null) anomalies.push(timestamp);
  const burst = burstAnomaly(events);
  if (burst !== null) anomalies.push(burst);
  const failures = repeatedFailures(events);
  if (failures !== null) anomalies.push(failures);
  const permission = permissionAnomaly(events);
  if (permission !== null) anomalies.push(permission);
  anomalies.push(...duplicateAnomalies(events));
  return anomalies;
}

export function compareAuditWindows(
  events: readonly NormalizedAuditEvent[],
  before: AuditWindow,
  after: AuditWindow,
): WindowComparison {
  const aggregate = (window: AuditWindow) =>
    aggregateAuditEvents(filterAuditEvents(events, { from: window.from, to: window.to }));
  const left = aggregate(before);
  const right = aggregate(after);
  const tools = new Set([...Object.keys(left.byTool), ...Object.keys(right.byTool)]);
  const byTool: Record<string, number> = {};
  for (const tool of tools) {
    const delta = (right.byTool[tool] ?? 0) - (left.byTool[tool] ?? 0);
    if (delta !== 0) byTool[tool] = delta;
  }
  return {
    before: left,
    after: right,
    deltas: {
      total: right.total - left.total,
      refusedOrFailed: right.refusedOrFailed - left.refusedOrFailed,
      byTool,
    },
    changeRate: left.total === 0 ? null : (right.total - left.total) / left.total,
  };
}

export function buildAuditReport(
  normalization: AuditNormalization,
  anomalies: readonly AuditAnomaly[],
  options: { window?: AuditFilter; generatedAt?: number } = {},
): AuditReport {
  const events = filterAuditEvents(normalization.events, options.window ?? {});
  const aggregate = aggregateAuditEvents(events);
  const validTimestamps = events.filter((event) => event.ts !== null).length;
  const recommendations: string[] = [];
  const invalidTimestamps = normalization.errors.filter(
    (error) => error.code === "INVALID_TIMESTAMP" || error.code === "MISSING_TIMESTAMP",
  ).length;

  if (normalization.errors.length > 0) {
    recommendations.push(
      `Corriger ou ignorer explicitement ${normalization.errors.length} ligne(s) illisible(s) avant toute analyse.`,
    );
  }
  if (invalidTimestamps > 0) {
    recommendations.push("Exclure les événements sans horodatage des analyses temporelles.");
  }
  if (aggregate.refusedOrFailedRate >= 0.2 && aggregate.total >= 5) {
    recommendations.push(
      `Taux d'échec élevé (${Math.round(aggregate.refusedOrFailedRate * 100)} %) : relire les verdicts par outil.`,
    );
  }
  if (anomalies.some((anomaly) => anomaly.type === "permission_refusals")) {
    recommendations.push("Vérifier les refus de permission côté guard : ils ne sont pas audités par le JSONL.");
  }
  recommendations.push(
    "Ne pas conclure à un incident : les anomalies sont statistiques et le journal n'est ni signé ni chaîné.",
  );

  const summary =
    `${aggregate.total} événement(s) analysé(s), ${validTimestamps} horodatage(s) exploitable(s), `
    + `${aggregate.refusedOrFailed} refus ou échec(s) (${Math.round(aggregate.refusedOrFailedRate * 100)} %), `
    + `${anomalies.length} anomalie(s) statistique(s), ${normalization.errors.length} erreur(s) de données.`;

  return {
    summary,
    generatedAt: options.generatedAt ?? null,
    indicators: {
      total: aggregate.total,
      validTimestamps,
      invalidRecords: normalization.errors.filter((error) => error.code === "INVALID_RECORD" || error.code === "TOOL_MISSING").length,
      refusedOrFailed: aggregate.refusedOrFailed,
      refusedOrFailedRate: aggregate.refusedOrFailedRate,
      window: { from: options.window?.from ?? null, to: options.window?.to ?? null },
    },
    byTool: Object.fromEntries(sortedEntries(aggregate.byTool)),
    byVerdict: Object.fromEntries(sortedEntries(aggregate.byVerdict)),
    byMission: Object.fromEntries(sortedEntries(aggregate.byMission)),
    byHour: aggregate.byHour,
    suspects: [...anomalies],
    dataErrors: normalization.errors.slice(0, 100),
    recommendations,
    limitations: [...LIMITATIONS],
  };
}

export type AuditAnalysis = {
  normalization: AuditNormalization;
  aggregate: AuditAggregate;
  anomalies: AuditAnomaly[];
  report: AuditReport;
};

/** Pipeline complet, déterministe : normalisation → filtre → agrégat → anomalies → rapport. */
export function analyzeAudit(
  records: readonly unknown[],
  options: { filter?: AuditFilter; generatedAt?: number } = {},
): AuditAnalysis {
  const normalization = normalizeAuditRecords(records);
  const filter = options.filter ?? {};
  const events = filterAuditEvents(normalization.events, filter);
  const anomalies = detectAuditAnomalies(normalization, filter);
  const report = buildAuditReport(normalization, anomalies, {
    window: filter,
    generatedAt: options.generatedAt,
  });
  return { normalization, aggregate: aggregateAuditEvents(events), anomalies, report };
}
