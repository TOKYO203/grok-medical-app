import { createHash } from "node:crypto";
import { clientIpSubject } from "./client-ip.server.ts";

export type RateLimitResult = {
  ok: boolean;
  remaining: number;
  resetAt: number;
  /** False only when the shared production store or its configuration is unavailable. */
  available?: boolean;
};

// Fallback en mémoire
type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();
const WINDOW_MS = 60_000;
const MAX_REQ = 20;
const MAX_BUCKETS = 10_000;

function unavailableResult(windowMs = WINDOW_MS): RateLimitResult {
  const retryWindow = Number.isFinite(windowMs) && windowMs > 0 ? windowMs : WINDOW_MS;
  return { ok: false, remaining: 0, resetAt: Date.now() + retryWindow, available: false };
}

/** Un budget invalide ne doit jamais désactiver silencieusement le plafond fournisseur. */
export function readDailyBudgetLimit(raw: string | undefined): number | null {
  if (raw === undefined) return 2_000;
  const value = raw.trim();
  if (!/^[0-9]+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}
// Audit 2026-11-16 : les sujets de quota (IP client, identifiants) ne doivent
// jamais être stockés EN CLAIR dans Redis — un accès lecture au store partagé
// (panneau Upstash, fuite de jeton) exposerait l'ensemble des adresses IP des
// visiteurs. Même doctrine que server/lib/rate-limit.ts : clé pseudonymisée
// par HMAC-like SHA-256 salé, sel OBLIGATOIRE en production (fail closed).
const DEV_FALLBACK_SALT = "optimus-dev-rate-limit-salt";

function rateLimitSalt(): string {
  const configured = process.env.RATE_LIMIT_SALT?.trim();
  if (configured) return configured;
  if (process.env.NODE_ENV === "production") {
    throw new Error("RATE_LIMIT_SALT must be configured in production");
  }
  return DEV_FALLBACK_SALT;
}

/** Pseudonymise un sujet avant stockage (mémoire ou Redis) : aucune PII. */
function pseudonymizeSubject(subject: string): string {
  return createHash("sha256")
    .update(`${rateLimitSalt()}:${subject}`, "utf8")
    .digest("hex");
}

function evict(now: number, incoming: number): void {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
  while (buckets.size + incoming > MAX_BUCKETS && buckets.size > 0) {
    const oldest = buckets.keys().next().value;
    if (oldest === undefined) break;
    buckets.delete(oldest);
  }
}

function rateLimitMemory(key: string, max = MAX_REQ, windowMs = WINDOW_MS): RateLimitResult {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt < now) {
    evict(now, 1);
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, remaining: max - 1, resetAt: now + windowMs };
  }
  if (b.count >= max) return { ok: false, remaining: 0, resetAt: b.resetAt };
  b.count += 1;
  return { ok: true, remaining: max - b.count, resetAt: b.resetAt };
}

// ⚠️ Lazy : pas d'I/O au module load (Cloudflare Workers interdit)
function getUpstashConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  return { url, token };
}

async function rateLimitUpstash(key: string, max: number, windowMs: number): Promise<RateLimitResult | null> {
  const cfg = getUpstashConfig();
  if (!cfg) return null;
  try {
    const res = await fetch(`${cfg.url}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["INCR", key],
        ["PEXPIRE", key, windowMs, "NX"],
        ["PTTL", key],
      ]),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{ result?: unknown; error?: unknown }>;
    if (
      !Array.isArray(data) ||
      data.length < 3 ||
      data.some((entry) => entry && "error" in entry) ||
      data[0]?.result === undefined ||
      data[1]?.result === undefined ||
      data[2]?.result === undefined
    ) {
      return null;
    }
    const results = [data[0].result, data[1].result, data[2].result];
    if (
      results.some(
        (value) =>
          (typeof value !== "number" && typeof value !== "string") ||
          (typeof value === "string" && value.trim() === ""),
      )
    ) {
      return null;
    }
    const count = Number(results[0]);
    const expiryResult = Number(results[1]);
    const pttl = Number(results[2]);
    if (
      !Number.isSafeInteger(count) ||
      count < 1 ||
      (expiryResult !== 0 && expiryResult !== 1) ||
      !Number.isSafeInteger(pttl) ||
      pttl < 0
    ) {
      return null;
    }
    const resetAt = Date.now() + pttl;
    return { ok: count <= max, remaining: Math.max(0, max - count), resetAt };
  } catch (err) {
    console.warn("[rate-limit] Upstash error:", err);
    return null;
  }
}

export async function rateLimitRequest(
  request: Request,
  scope: string,
  max = MAX_REQ,
  windowMs = WINDOW_MS,
): Promise<RateLimitResult> {
  let key: string;
  try {
    const subject = clientIpSubject(request.headers);
    key = `optimus:ratelimit:${scope}:${pseudonymizeSubject(subject)}`;
  } catch (error) {
    if (process.env.NODE_ENV === "production") {
      console.error("[rate-limit] production limiter configuration unavailable", error);
      return unavailableResult();
    }
    throw error;
  }
  const upstash = await rateLimitUpstash(key, max, windowMs);
  if (upstash) return upstash;
  if (process.env.NODE_ENV === "production") {
    console.error("[rate-limit] shared production store missing or failing");
    return unavailableResult(windowMs);
  }
  return rateLimitMemory(key, max, windowMs);
}

// Sync fallback pour admin-auth.server.ts — la clé composée (scope + sujet)
// est pseudonymisée elle aussi : aucune PII, même dans le seau mémoire.
export function rateLimit(key: string, max = MAX_REQ, windowMs = WINDOW_MS): RateLimitResult {
  return rateLimitMemory(`optimus:ratelimit:${pseudonymizeSubject(key)}`, max, windowMs);
}

export function retryAfterSeconds(result: RateLimitResult): number {
  return Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000));
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Budget GLOBAL, tous sujets confondus, sur une fenêtre longue.
 *
 * Le limiteur par IP protège d'un client ; il ne protège pas d'un poste de coût
 * (proxy IA facturé au propriétaire) attaqué depuis mille IP. La clé est datée
 * par fenêtre : le compteur repart de zéro sans purge. En production, Upstash
 * est obligatoire : un repli mémoire par isolate permettrait de dépasser le
 * plafond global en répartissant les appels sur plusieurs Workers.
 */
export async function consumeGlobalBudget(
  scope: string,
  max: number,
  windowMs: number = DAY_MS,
): Promise<RateLimitResult> {
  const windowIndex = Math.floor(Date.now() / windowMs);
  const key = `optimus:budget:${scope}:${windowIndex}`;
  const upstash = await rateLimitUpstash(key, max, windowMs);
  if (upstash) return upstash;
  if (process.env.NODE_ENV === "production") {
    console.error("[rate-limit] global AI budget unavailable: shared Upstash store missing or failing");
    return unavailableResult(windowMs);
  }
  return rateLimitMemory(key, max, windowMs);
}
