import { createFileRoute } from "@tanstack/react-router";
import { getSql } from "@/lib/db";
import { rateLimitRequest, retryAfterSeconds } from "@/lib/security/rate-limit.server";
import {
  adminSessionCookie,
  signAdminSessionToken,
} from "@/lib/security/admin-auth.server";

const HASH_BYTES = 32;
const MAX_BODY_BYTES = 4 * 1024;

// Audit 2026-11-16 : la vérification PBKDF2 devient fail closed sur la FORME
// du hash stocké. Avant, elle acceptait n'importe quel nombre d'itérations
// (`iterations < 1` seul refusé) et n'importe quel algo — y compris SHA-1 —
// dès lors que la ligne `admin_config` était malformée ou dégradée : un hash
// écrit avec 1 itération aurait été validé sans bruit. Désormais : algo limité
// à SHA-256/384/512 et plancher d'itérations aligné sur OWASP (≥ 100 000, le
// générateur `scripts/set-admin-password.mjs` écrit 210 000).
const MIN_PBKDF2_ITERATIONS = 100_000;
const ALLOWED_PBKDF2_HASHES: ReadonlySet<string> = new Set(["sha256", "sha384", "sha512"]);

/**
 * Admin password check. Two independent limits, both fail closed:
 *   - attempts are throttled on the TRUSTED client IP (a forged
 *     `x-forwarded-for` cannot buy a fresh budget), and
 *   - the comparison is length-blind, so the response cannot be used as an
 *     oracle for the secret's size.
 *
 * The response carries only `{ valid }`, plus on success the session token
 * (`{ valid: true, token }`) — never the password and never the stored hash.
 * It used to echo a `debug` block containing the ADMIN_PASSWORD length, which
 * handed an anonymous caller the exact key length to brute-force against.
 */

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/**
 * Constant-time string comparison with no length oracle: both sides are hashed
 * first, so unequal-length inputs still take the same, fixed number of
 * operations instead of returning early on a length mismatch.
 */
async function secretsMatch(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [da, db] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const va = new Uint8Array(da);
  const vb = new Uint8Array(db);
  let diff = 0;
  for (let i = 0; i < va.length; i++) diff |= va[i] ^ vb[i];
  return diff === 0;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 5) return false;
  const algo = parts[0];
  const hashName = parts[1].toLowerCase();
  const iterStr = parts[2];
  const saltB64 = parts[3];
  const hashB64 = parts[4];
  if (algo !== "pbkdf2") return false;
  if (!ALLOWED_PBKDF2_HASHES.has(hashName)) return false;
  const iterations = parseInt(iterStr, 10);
  if (!Number.isFinite(iterations) || iterations < MIN_PBKDF2_ITERATIONS) return false;

  try {
    const salt = b64ToBytes(saltB64);
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw", enc.encode(password), "PBKDF2", false, ["deriveBits"],
    );
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt: salt as BufferSource, iterations, hash: `SHA-${hashName.slice(3)}` },
      key, HASH_BYTES * 8,
    );
    const computed = bytesToB64(new Uint8Array(bits));
    return await secretsMatch(computed, hashB64);
  } catch {
    return false;
  }
}

async function loadStoredHash(): Promise<string | null> {
  try {
    const sql = await getSql();
    const rows = (await sql(
      ["SELECT value FROM admin_config WHERE key = 'admin_password_hash' LIMIT 1"] as unknown as TemplateStringsArray,
    )) as Array<{ value?: string }>;
    if (Array.isArray(rows) && rows.length > 0 && typeof rows[0]?.value === "string") {
      return rows[0].value;
    }
  } catch (e) {
    console.warn("[admin-verify] DB read failed:", (e as Error).message);
  }
  return null;
}

export const Route = createFileRoute("/api/admin-verify")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Audit 2026-11-24 : protection anti-CSRF de « login CSRF ». Sans
        // vérification d'origine, un site tiers pouvait soumettre le mot de
        // passe admin à la place du visiteur (ou l'inviter à se « connecter »
        // sur son propre compteur de tentatives). On refuse toute requête qui
        // déclare une Origin d'un autre hôte que le `Host` servi. Une requête
        // sans Origin (curl, service-to-service) reste acceptée : les non-
        // navigateurs n'ont pas d'origine et sont déjà throttlés sur l'IP.
        const origin = request.headers.get("origin");
        if (origin) {
          const host = request.headers.get("host") ?? "";
          let sameOrigin = false;
          try {
            sameOrigin = new URL(origin).host === host;
          } catch {
            sameOrigin = false;
          }
          if (!sameOrigin) {
            return new Response(JSON.stringify({ valid: false }), {
              status: 403,
              headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
            });
          }
        }

        // Throttle before doing any work. Unparseable/oversized bodies and wrong
        // guesses all consume the same budget, so the endpoint cannot be used as
        // an unthrottled oracle.
        const decision = await rateLimitRequest(request, "admin-verify", 10, 5 * 60_000);
        if (!decision.ok) {
          return new Response(JSON.stringify({ error: "Trop de tentatives." }), {
            status: 429,
            headers: {
              "Content-Type": "application/json",
              "Retry-After": String(retryAfterSeconds(decision)),
            },
          });
        }

        const declared = Number(request.headers.get("content-length"));
        if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
          return new Response(JSON.stringify({ error: "Requête trop volumineuse." }), {
            status: 413,
            headers: { "Content-Type": "application/json" },
          });
        }

        const raw = await request.text().catch(() => "");
        if (raw.length > MAX_BODY_BYTES) {
          return new Response(JSON.stringify({ error: "Requête trop volumineuse." }), {
            status: 413,
            headers: { "Content-Type": "application/json" },
          });
        }

        let body: { adminKey?: unknown; operator?: unknown } = {};
        try {
          const parsed = JSON.parse(raw || "{}");
          if (parsed && typeof parsed === "object") {
            body = parsed as { adminKey?: unknown; operator?: unknown };
          }
        } catch {
          body = {};
        }
        const key = typeof body.adminKey === "string" ? body.adminKey.trim() : "";
        const operator =
          typeof body.operator === "string" ? body.operator.trim().toLowerCase() : "";

        const storedHash = await loadStoredHash();
        let valid = storedHash
          ? await verifyPassword(key, storedHash)
          : await (async () => {
              const expected = (process.env.ADMIN_PASSWORD ?? "").trim();
              if (expected.length === 0) return false;
              return secretsMatch(key, expected);
            })();

        /**
         * Identité nominative : l'opérateur déclare son email, et le serveur
         * exige qu'il appartienne à `ADMIN_EMAILS` (allowlist déjà utilisée par
         * le contenu). En production, une allowlist vide refuse tout le monde ;
         * en dev/preview, une allowlist vide accepte un email bien formé pour
         * ne pas bloquer le développement local.
         */
        if (valid) {
          const { adminEmailAllowlist } = await import("@/server/licence-session.server");
          const allowed = adminEmailAllowlist();
          const production =
            process.env.NODE_ENV === "production" ||
            process.env.VERCEL === "1" ||
            process.env.CF_PAGES === "1";
          const wellFormed =
            operator.length > 0 &&
            operator.length <= 320 &&
            /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(operator);
          const allowedOperator =
            allowed.length > 0 ? allowed.includes(operator) : !production;
          if (!wellFormed || !allowedOperator) valid = false;
        }

        // Pentest §5 : la session admin est aussi posée en cookie HttpOnly par
        // le serveur ; le garde /admin* (server/middleware/admin-guard.ts)
        // refuse les pages back-office en 403 sans cookie valide. Le jeton est
        // un HMAC horodaté dérivé du secret — jamais le mot de passe.
        // Audit 2026-11-14 : le cookie de session admin n'est posé QUE lorsque
        // le mot de passe est validé.
        // Correctif 2026-12-02 : le même jeton est renvoyé au client pour le
        // localStorage, qui ne doit plus jamais contenir le mot de passe. Si
        // ADMIN_PASSWORD est absent, `signAdminSessionToken()` renvoie null :
        // on n'ajoute alors ni cookie ni token, et `valid` est renvoyé tel quel.
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        };
        let sessionToken: string | null = null;
        if (valid) {
          sessionToken = signAdminSessionToken(Date.now(), operator);
          if (sessionToken) headers["Set-Cookie"] = adminSessionCookie(sessionToken);
        }

        return new Response(
          JSON.stringify(
            sessionToken ? { valid, token: sessionToken, actor: operator } : { valid },
          ),
          { status: 200, headers },
        );
      },
    },
  },
});
