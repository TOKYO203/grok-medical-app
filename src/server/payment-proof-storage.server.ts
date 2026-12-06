/**
 * Stockage PRIVÉ des preuves de paiement (Supabase Storage).
 *
 * Le bucket `payment-proofs` n'est jamais public : aucune URL publique n'est
 * construite ici. L'acheteur dépose son justificatif via
 * `/api/purchase-proof`, et l'opérateur obtient un lien signé de 60 secondes
 * via `getPaymentProofUrl`. Le chemin de l'objet n'est jamais renvoyé au client.
 */
import {
  mergedServerEnv,
  resolveSupabaseServiceKey,
  resolveSupabaseUrl,
  type EnvLike,
} from "./supabase-env.server";

export const PAYMENT_PROOF_BUCKET = "payment-proofs";
export const PAYMENT_PROOF_MAX_BYTES = 8 * 1024 * 1024;

export const PAYMENT_PROOF_TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

type Config = { url: string; key: string };

function config(env: EnvLike = mergedServerEnv()): Config | null {
  const url = resolveSupabaseUrl(env).replace(/\/+$/, "");
  const key = resolveSupabaseServiceKey(env);
  if (!url || !key) return null;
  return { url, key };
}

export function isPaymentProofStorageConfigured(env: EnvLike = mergedServerEnv()): boolean {
  return config(env) !== null;
}

function encodePath(path: string): string {
  return path
    .split("/")
    .filter(Boolean)
    .map((part) => encodeURIComponent(part))
    .join("/");
}

function authHeaders(cfg: Config): HeadersInit {
  return {
    Authorization: `Bearer ${cfg.key}`,
    apikey: cfg.key,
  };
}

let bucketReady = false;

/**
 * Crée le bucket privé s'il n'existe pas. Idempotent : un 409 (déjà créé) est
 * traité comme un succès. Le bucket reste privé (`public: false`).
 */
export async function ensurePaymentProofBucket(
  fetchImpl: typeof fetch = fetch,
  env: EnvLike = mergedServerEnv(),
): Promise<boolean> {
  const cfg = config(env);
  if (!cfg) return false;
  if (bucketReady) return true;

  const base = `${cfg.url}/storage/v1/bucket/${PAYMENT_PROOF_BUCKET}`;
  try {
    const existing = await fetchImpl(base, { headers: authHeaders(cfg) });
    if (existing.ok) {
      bucketReady = true;
      return true;
    }
    if (existing.status !== 404) return false;

    const created = await fetchImpl(`${cfg.url}/storage/v1/bucket`, {
      method: "POST",
      headers: { ...authHeaders(cfg), "Content-Type": "application/json" },
      body: JSON.stringify({
        id: PAYMENT_PROOF_BUCKET,
        name: PAYMENT_PROOF_BUCKET,
        public: false,
        file_size_limit: PAYMENT_PROOF_MAX_BYTES,
        allowed_mime_types: Object.keys(PAYMENT_PROOF_TYPES),
      }),
    });
    if (created.ok || created.status === 409) {
      bucketReady = true;
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function uploadPaymentProof(input: {
  key: string;
  bytes: Uint8Array;
  contentType: string;
  fetchImpl?: typeof fetch;
  env?: EnvLike;
}): Promise<boolean> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const env = input.env ?? mergedServerEnv();
  const cfg = config(env);
  if (!cfg) return false;
  if (!(await ensurePaymentProofBucket(fetchImpl, env))) return false;

  const objectUrl = `${cfg.url}/storage/v1/object/${PAYMENT_PROOF_BUCKET}/${encodePath(input.key)}`;
  try {
    const response = await fetchImpl(objectUrl, {
      method: "PUT",
      headers: {
        ...authHeaders(cfg),
        "Content-Type": input.contentType,
        "x-upsert": "false",
      },
      body: new Blob([Uint8Array.from(input.bytes)], { type: input.contentType }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Lien signé court (par défaut 60 s). Retourne `null` si le stockage n'est pas
 * configuré ou si Supabase refuse — jamais une URL publique de repli.
 */
export async function signedPaymentProofUrl(
  key: string,
  expiresInSeconds = 60,
  fetchImpl: typeof fetch = fetch,
  env: EnvLike = mergedServerEnv(),
): Promise<string | null> {
  const cfg = config(env);
  if (!cfg) return null;
  const objectPath = `${PAYMENT_PROOF_BUCKET}/${encodePath(key)}`;
  try {
    const response = await fetchImpl(
      `${cfg.url}/storage/v1/object/sign/${objectPath}`,
      {
        method: "POST",
        headers: { ...authHeaders(cfg), "Content-Type": "application/json" },
        body: JSON.stringify({ expiresIn: Math.max(15, Math.min(300, expiresInSeconds)) }),
      },
    );
    if (!response.ok) return null;
    const payload = (await response.json().catch(() => null)) as { signedURL?: unknown } | null;
    const signed = typeof payload?.signedURL === "string" ? payload.signedURL : "";
    if (!signed) return null;
    if (/^https?:\/\//i.test(signed)) return signed;
    if (signed.startsWith("/storage/v1/")) return `${cfg.url}${signed}`;
    return `${cfg.url}/storage/v1${signed.startsWith("/") ? "" : "/"}${signed}`;
  } catch {
    return null;
  }
}
