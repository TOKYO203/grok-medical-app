import { createHash, createHmac, hkdfSync, timingSafeEqual } from "node:crypto";
import { clientIpSubject } from "./client-ip.server.ts";
import { rateLimit } from "./rate-limit.server.ts";

/**
 * Shared admin-password guard for the `/admin*` server functions — server-only.
 *
 * Replaces the inline `adminKey === expected` comparisons that guarded licence
 * issuance, licence revocation and content moderation. That pattern had two
 * defects:
 *   1. it short-circuits on the first differing character, so response timing
 *      leaked how much of the secret had been guessed correctly, and
 *   2. callers had no throttling at all, so the (single, shared) admin password
 *      could be guessed at wire speed.
 *
 * Both are fixed here rather than at each call site so a future admin function
 * inherits them by construction.
 */

/** Length-blind constant-time comparison of a candidate against ADMIN_PASSWORD. */
export function adminSecretMatches(candidate: string): boolean {
  const expected = (process.env.ADMIN_PASSWORD ?? "").trim();
  if (expected.length === 0) return false; // unset => fail closed
  // Hash both sides first: the digests are always 32 bytes, so the comparison
  // never returns early on a length mismatch and leaks nothing about the size.
  const a = createHash("sha256").update(candidate, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}

/** Consume one attempt from the caller's budget. Throws when exhausted. */
export async function enforceAdminAttempt(
  scope: string,
  limit = 60,
  windowMs = 60_000,
): Promise<void> {
  let headers: Headers | undefined;
  try {
    const mod = await import("@tanstack/react-start/server");
    headers = mod.getRequest?.()?.headers;
  } catch {
    headers = undefined;
  }
  const decision = rateLimit(`${scope}:${clientIpSubject(headers)}`, limit, windowMs);
  if (!decision.ok) {
    throw new Error("Trop de tentatives d'authentification. Réessayez plus tard.");
  }
}

/**
 * Throttle, then verify. Throws `Forbidden: admin key invalid` when neither
 * proof matches — the client keys off /forbidden/i to route back to sign-in.
 *
 * Deux preuves sont acceptées, et le throttle s'applique aux deux AVANT toute
 * comparaison (aucun chemin ne contourne le budget de tentatives) :
 *   1. le jeton de session HMAC horodaté délivré par `/api/admin-verify`
 *      (chemin normal : c'est ce que le client stocke désormais). Il porte
 *      l'email opérateur, ce qui rend l'action attribuable ;
 *   2. le mot de passe admin brut (secours CLI/scripts, jamais persisté côté
 *      navigateur). Son acteur est alors `admin-password`.
 * La valeur testée n'est jamais journalisée.
 */
export async function requireAdminKey(
  adminKey: string,
  scope: string,
  limit = 60,
  windowMs = 60_000,
): Promise<{ actor: string }> {
  await enforceAdminAttempt(scope, limit, windowMs);
  const session = readAdminSessionToken(adminKey);
  if (session) return { actor: session.actor };
  if (adminSecretMatches(adminKey)) return { actor: "admin-password" };
  throw new Error("Forbidden: admin key invalid");
}

// ─── Session admin côté serveur (pentest 2026-11-09 §5, issue #453) ────────
//
// Avant, la session admin ne vivait QUE dans le localStorage du navigateur :
// le serveur ne pouvait pas distinguer un admin d'un visiteur anonyme, et
// /admin* répondait 200 en anonyme (cartographie de l'interface offerte à
// l'attaquant). Désormais, /api/admin-verify pose un cookie HttpOnly portant
// un jeton HMAC-SHA256 horodaté (TTL 7 j), et le garde serveur
// (server/middleware/admin-guard.ts) refuse /admin* en 403 sans cookie valide.
// Le mot de passe ne quitte jamais le serveur : il sert seulement de clé HMAC.

export const ADMIN_SESSION_COOKIE = "optimus_admin";

/** TTL de la session admin, aligné sur `TTL_MS` de `admin-login.tsx` (7 j). */
export const ADMIN_SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

/** Clé HMAC dérivée du secret serveur ; `null` si ADMIN_PASSWORD est absent. */
function adminSessionKey(): Uint8Array | null {
  const secret = (process.env.ADMIN_PASSWORD ?? "").trim();
  if (secret.length === 0) return null; // unset => pas de session serveur
  // HKDF-SHA256 plutôt qu'un simple SHA-256 : le mot de passe admin est choisi
  // par un humain, donc à entropie inconnue. Une KDF dédiée évite de réutiliser
  // directement le condensé du secret comme clé HMAC.
  const derived = hkdfSync(
    "sha256",
    Buffer.from(secret, "utf8"),
    Buffer.alloc(0),
    Buffer.from("optimus-admin-session-v1", "utf8"),
    32,
  );
  return new Uint8Array(derived);
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array | null {
  try {
    const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/**
 * Jeton de session admin v2 : `<b64url(actor)>.<epochSecondes>.<HMAC>`.
 * L'acteur est l'email opérateur validé par `/api/admin-verify` ; il rend
 * chaque action attribuable dans `admin_actions`. `null` quand ADMIN_PASSWORD
 * n'est pas configuré : aucun cookie ne doit être posé dans ce cas.
 */
export function signAdminSessionToken(
  nowMs: number = Date.now(),
  actor = "admin",
): string | null {
  const key = adminSessionKey();
  if (!key) return null;
  const normalizedActor = normalizeActor(actor);
  if (!normalizedActor) return null;
  const issuedAt = Math.floor(nowMs / 1000);
  const actorPart = toBase64Url(new TextEncoder().encode(normalizedActor));
  const mac = createHmac("sha256", key)
    .update(`admin-session:${issuedAt}:${normalizedActor}`)
    .digest();
  return `${actorPart}.${issuedAt}.${toBase64Url(new Uint8Array(mac))}`;
}

export type AdminSessionProof = { actor: string; issuedAt: number };

function normalizeActor(actor: string): string {
  return actor.trim().toLowerCase().slice(0, 320);
}

/** Vérifie un jeton de session admin (signature + fraîcheur + acteur). */
export function readAdminSessionToken(
  token: string | null | undefined,
  nowMs: number = Date.now(),
  ttlSeconds: number = ADMIN_SESSION_TTL_SECONDS,
): AdminSessionProof | null {
  const key = adminSessionKey();
  if (!key || !token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [actorPart, issuedPart, macPart] = parts;
  const issuedAt = Number(issuedPart);
  if (!Number.isInteger(issuedAt)) return null;
  const now = Math.floor(nowMs / 1000);
  if (issuedAt > now || now - issuedAt > ttlSeconds) return null;

  let actor: string;
  try {
    const bytes = fromBase64Url(actorPart);
    if (!bytes) return null;
    actor = normalizeActor(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
  if (!actor) return null;

  const expected = createHmac("sha256", key)
    .update(`admin-session:${issuedAt}:${actor}`)
    .digest();
  const provided = fromBase64Url(macPart);
  if (!provided || provided.length !== expected.length) return null;
  if (!timingSafeEqual(new Uint8Array(provided), new Uint8Array(expected))) return null;
  return { actor, issuedAt };
}

/** Compatibilité booléenne pour le garde de page. */
export function verifyAdminSessionToken(
  token: string | null | undefined,
  nowMs: number = Date.now(),
  ttlSeconds: number = ADMIN_SESSION_TTL_SECONDS,
): boolean {
  return readAdminSessionToken(token, nowMs, ttlSeconds) !== null;
}

/** Attribut Set-Cookie de session (HttpOnly, Secure, SameSite=Lax, 7 j). */
export function adminSessionCookie(token: string): string {
  return `${ADMIN_SESSION_COOKIE}=${token}; Path=/; Max-Age=${ADMIN_SESSION_TTL_SECONDS}; SameSite=Lax; HttpOnly; Secure`;
}

/** Attribut Set-Cookie d'effacement de la session admin. */
export function clearAdminSessionCookie(): string {
  return `${ADMIN_SESSION_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax; HttpOnly; Secure`;
}
