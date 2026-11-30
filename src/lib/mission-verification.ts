/**
 * Verification Engine — journal des validations réellement tentées.
 *
 * Distinction stricte : `passed`, `failed`, `refused`, `not_verified`.
 * Un `not_verified` n'est jamais compté comme un succès ; il est visible dans le
 * rapport et dans les risques résiduels. Les commandes sont enregistrées telles
 * qu'elles ont été demandées, jamais réécrites en « succès ».
 */
import type { VerificationOutcome, VerificationRecord } from "./mission-types.ts";

const MAX_RECORDS = 500;

export type VerificationCounts = Record<VerificationOutcome, number>;

export function verificationSummary(records: readonly VerificationRecord[]): VerificationCounts {
  const counts: VerificationCounts = { passed: 0, failed: 0, refused: 0, not_verified: 0 };
  for (const record of records) counts[record.outcome] += 1;
  return counts;
}

/** Dernier résultat par tâche : une tâche refusée puis réussie est un succès. */
export function latestOutcomes(records: readonly VerificationRecord[]): Map<string, VerificationOutcome> {
  const latest = new Map<string, VerificationOutcome>();
  for (const record of records) latest.set(record.taskId, record.outcome);
  return latest;
}

export function latestCounts(records: readonly VerificationRecord[]): VerificationCounts {
  const counts: VerificationCounts = { passed: 0, failed: 0, refused: 0, not_verified: 0 };
  for (const outcome of latestOutcomes(records).values()) counts[outcome] += 1;
  return counts;
}

export function appendVerification(
  records: VerificationRecord[],
  record: VerificationRecord,
): void {
  records.push(record);
  if (records.length > MAX_RECORDS) records.splice(0, records.length - MAX_RECORDS);
}

export function hasPassed(records: readonly VerificationRecord[]): boolean {
  return records.some((record) => record.outcome === "passed");
}

export function hasBlockingFailure(records: readonly VerificationRecord[]): boolean {
  return records.some((record) => record.outcome === "failed" || record.outcome === "refused");
}

/** Un `passed` devenu `failed`/`refused`/`not_verified` est une régression. */
export function detectRegressions(
  previous: readonly VerificationRecord[],
  current: readonly VerificationRecord[],
): Array<{ taskId: string; from: VerificationOutcome; to: VerificationOutcome }> {
  const latest = new Map<string, VerificationOutcome>();
  for (const record of current) latest.set(record.taskId, record.outcome);
  const regressions: Array<{ taskId: string; from: VerificationOutcome; to: VerificationOutcome }> = [];
  const seen = new Set<string>();
  for (const record of previous) {
    if (record.outcome !== "passed" || seen.has(record.taskId)) continue;
    seen.add(record.taskId);
    const now = latest.get(record.taskId);
    if (now !== undefined && now !== "passed") {
      regressions.push({ taskId: record.taskId, from: record.outcome, to: now });
    }
  }
  return regressions;
}

export function outcomeFromError(error: unknown): VerificationOutcome {
  const message = error instanceof Error ? error.message : String(error);
  return /refus|forbidden|denied|permission|sandbox/i.test(message) ? "refused" : "failed";
}
