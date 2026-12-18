import { createHash } from "node:crypto";
import {
  defineEventHandler,
  getMethod,
  readRawBody,
  setHeader,
  setResponseStatus,
} from "h3";
import { getSql } from "@/lib/db";
import { signLicenseReceipt } from "@/content/license-receipt.server";
import { getClientIp } from "../../lib/client-ip";
import { applyRateLimitHeaders, consumeRateLimit } from "../../lib/rate-limit";

type ActivationBody = {
  key?: unknown;
  optimusId?: unknown;
  deviceId?: unknown;
};

type ActivatedLicense = {
  id: string;
  product: string;
  expires_at: string | Date | null;
  activated_at: string | Date;
};

const MAX_BODY_BYTES = 4 * 1024;

function jsonError(event: Parameters<Parameters<typeof defineEventHandler>[0]>[0], status: number, message: string) {
  setResponseStatus(event, status);
  return { error: message };
}

function normalizeKey(value: unknown): string {
  return String(value ?? "").trim().toUpperCase().replace(/\s+/g, "");
}

function keyHash(key: string): string {
  return createHash("sha256").update(key, "utf8").digest("hex");
}

function isoTimestamp(value: string | Date): string {
  return new Date(value).toISOString();
}

export default defineEventHandler(async (event) => {
  setHeader(event, "Cache-Control", "no-store");

  if (getMethod(event).toUpperCase() !== "POST") {
    return jsonError(event, 405, "Method Not Allowed");
  }

  // Keep the deployed H3 handler security-equivalent to the TanStack handler:
  // throttle every attempt before parsing or touching the license database.
  const clientIp = getClientIp(event);
  const subject = clientIp || "unknown-client";
  try {
    const decision = await consumeRateLimit({
      scope: "license-activate",
      subject,
      limit: 8,
      windowSeconds: 60,
    });
    applyRateLimitHeaders(event, decision);
    if (!decision.allowed) {
      return jsonError(event, 429, "Trop de tentatives. Réessayez plus tard.");
    }
  } catch (error) {
    console.error("[licenses] rate limiter unavailable", error);
    return jsonError(
      event,
      503,
      "Le service d'activation sécurisée est temporairement indisponible.",
    );
  }

  const declaredLength = Number(event.node.req.headers["content-length"] ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return jsonError(event, 413, "Requête trop volumineuse.");
  }

  let body: ActivationBody;
  try {
    const raw = await readRawBody(event);
    if (!raw || Buffer.byteLength(raw) > MAX_BODY_BYTES) {
      return jsonError(event, raw ? 413 : 400, raw ? "Requête trop volumineuse." : "Corps de requête invalide");
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return jsonError(event, 400, "Corps de requête invalide");
    }
    body = parsed as ActivationBody;
  } catch {
    return jsonError(event, 400, "Corps de requête invalide");
  }

  const key = normalizeKey(body.key);
  const optimusId = String(body.optimusId ?? "").trim().toUpperCase();
  const deviceId = String(body.deviceId ?? "").trim();

  if (
    !/^OPT-(?:[A-F0-9]{4}-){5}[A-F0-9]{4}$/.test(key) ||
    !/^OM-[A-F0-9]{8}$/.test(optimusId) ||
    !/^[a-f0-9]{12}$/i.test(deviceId)
  ) {
    return jsonError(event, 400, "Clé ou identifiant invalide.");
  }

  const privateKey = process.env.LICENSE_SIGNING_PRIVATE_KEY?.trim();
  if (!privateKey) {
    return jsonError(
      event,
      503,
      "Le service d'activation sécurisée est temporairement indisponible.",
    );
  }

  let license: ActivatedLicense | undefined;
  try {
    const sql = await getSql();
    const rows = await sql.query<ActivatedLicense>(
      `update activation_keys
         set device_id = coalesce(device_id, $2),
             activated_at = coalesce(activated_at, now())
       where key_hash = $1
         and optimus_id = $3
         and revoked_at is null
         and (expires_at is null or expires_at > now())
         and (device_id is null or device_id = $2)
       returning id, product, expires_at, activated_at`,
      [keyHash(key), deviceId, optimusId],
    );
    license = rows[0];
  } catch (error) {
    console.error("[licenses] activation database error", error);
    return jsonError(
      event,
      503,
      "Le service d'activation sécurisée est temporairement indisponible.",
    );
  }

  if (!license) {
    return jsonError(
      event,
      401,
      "Cette clé est invalide, expirée, révoquée ou déjà liée à un autre appareil.",
    );
  }

  try {
    const receipt = signLicenseReceipt(
      {
        version: 1,
        licenseId: license.id,
        product: license.product,
        optimusId,
        deviceId: deviceId.toLowerCase(),
        issuedAt: isoTimestamp(license.activated_at),
        expiresAt: license.expires_at === null ? null : isoTimestamp(license.expires_at),
      },
      privateKey,
    );
    return { ok: true, product: license.product, expiresAt: receipt.payload.expiresAt, receipt };
  } catch (error) {
    console.error("[licenses] receipt signing failed", error);
    return jsonError(
      event,
      503,
      "Le service d'activation sécurisée est temporairement indisponible.",
    );
  }
});
