/**
 * Retry Manager — tentatives bornées, jamais de répétition interdite.
 *
 * Règles :
 * - `passed` → aucune tentative supplémentaire.
 * - `refused` / `not_verified` → aucune tentative : réessayer ne changerait rien
 *   (refus de permission ou absence d'outil de vérification).
 * - erreur de permission ou fatale → arrêt, intervention humaine indispensable.
 * - erreur transitoire → retry tant que `attempts < maxAttempts`.
 */
import type { VerificationOutcome } from "./mission-types.ts";

export type FailureKind = "transient" | "permission" | "fatal" | "verification";

export type RetryDecision =
  | { retry: true; reason: string }
  | { retry: false; reason: string; requiresHuman: boolean };

const TRANSIENT = /timeout|timed out|econnreset|etimedout|eagain|temporaire|busy|locked|429|502|503|504/i;
const PERMISSION = /eacces|eperm|permission|refus|forbidden|sandbox_partial|denied/i;
const VERIFICATION = /verification|vérification|assert|expected|introuvable|not found/i;

export function classifyFailure(message: string): FailureKind {
  if (PERMISSION.test(message)) return "permission";
  if (TRANSIENT.test(message)) return "transient";
  if (VERIFICATION.test(message)) return "verification";
  return "fatal";
}

export type RetryInput = {
  outcome: VerificationOutcome | "failed";
  attempts: number;
  maxAttempts: number;
  error?: string | null;
};

export function retryDecision(input: RetryInput): RetryDecision {
  const maxAttempts = Math.max(1, Math.floor(input.maxAttempts));
  if (input.outcome === "passed") {
    return { retry: false, reason: "déjà validé", requiresHuman: false };
  }
  if (input.outcome === "refused") {
    return { retry: false, reason: "refus de permission — non réessayable", requiresHuman: true };
  }
  if (input.outcome === "not_verified") {
    return { retry: false, reason: "aucun outil de vérification — non réessayable", requiresHuman: true };
  }
  if (input.attempts >= maxAttempts) {
    // Épuisement des tentatives : la mission échoue, mais reste reprenable.
    return { retry: false, reason: `tentatives épuisées (${input.attempts}/${maxAttempts})`, requiresHuman: false };
  }
  const kind = classifyFailure(input.error ?? "");
  if (kind === "permission") {
    return { retry: false, reason: "erreur de permission — intervention humaine", requiresHuman: true };
  }
  if (kind === "fatal") {
    return { retry: false, reason: "erreur fatale — non réessayable", requiresHuman: true };
  }
  if (kind === "verification") {
    return { retry: true, reason: `échec de vérification, correction ${input.attempts + 1}/${maxAttempts}` };
  }
  return { retry: true, reason: `erreur transitoire (${kind}), tentative ${input.attempts + 1}/${maxAttempts}` };
}
