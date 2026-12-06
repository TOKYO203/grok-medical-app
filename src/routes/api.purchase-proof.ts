import { createFileRoute } from "@tanstack/react-router";
import { rateLimitRequest, retryAfterSeconds } from "@/lib/security/rate-limit.server";

const MAX_BYTES = 8 * 1024 * 1024;

const ALLOWED_TYPES = new Map<string, string>([
  ["application/pdf", "pdf"],
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function signatureMatches(bytes: Uint8Array, contentType: string): boolean {
  if (contentType === "application/pdf") {
    return String.fromCharCode(...bytes.subarray(0, 5)) === "%PDF-";
  }
  if (contentType === "image/jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (contentType === "image/png") {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (contentType === "image/webp") {
    return (
      bytes.length >= 12 &&
      String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" &&
      String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP"
    );
  }
  return false;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as unknown as BufferSource);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function json(body: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      ...headers,
    },
  });
}

export const Route = createFileRoute("/api/purchase-proof")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const decision = await rateLimitRequest(request, "purchase-proof", 10, 60_000);
        if (!decision.ok) {
          return json(
            { error: "rate_limited" },
            429,
            { "Retry-After": String(retryAfterSeconds(decision)) },
          );
        }

        const bearer = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
        let userId: string;
        try {
          const { requireUserId } = await import("@/lib/auth/verify.server");
          userId = await requireUserId(bearer || undefined);
        } catch {
          return json({ error: "unauthorized" }, 401);
        }

        let form: FormData;
        try {
          form = await request.formData();
        } catch {
          return json({ error: "invalid_form" }, 400);
        }
        const reference = String(form.get("reference") ?? "").trim();
        const file = form.get("file");
        if (!reference || !(file instanceof File)) {
          return json({ error: "missing_reference_or_file" }, 400);
        }
        if (file.size <= 0 || file.size > MAX_BYTES) {
          return json({ error: "invalid_size", maxBytes: MAX_BYTES }, 413);
        }
        const contentType = file.type;
        const expectedExtension = ALLOWED_TYPES.get(contentType);
        if (!expectedExtension || extensionOf(file.name) !== expectedExtension) {
          return json({ error: "unsupported_type" }, 415);
        }

        const bytes = new Uint8Array(await file.arrayBuffer());
        if (!signatureMatches(bytes, contentType)) {
          return json({ error: "signature_mismatch" }, 415);
        }

        const { getSql } = await import("@/lib/db");
        const { ownedPurchase } = await import("@/features/purchase/shared/helpers.server");
        const sql = await getSql();
        const order = await ownedPurchase(sql, reference, userId);
        if (!order) return json({ error: "not_found" }, 404);
        if (order.status !== "proof_ready") {
          return json({ error: "order_not_ready", status: order.status }, 409);
        }

        const digest = await sha256Hex(bytes);
        const key = `proofs/${reference}/${crypto.randomUUID()}.${expectedExtension}`;
        const { uploadPaymentProof } = await import("@/server/payment-proof-storage.server");
        const stored = await uploadPaymentProof({ key, bytes, contentType });
        if (!stored) return json({ error: "storage_unavailable" }, 503);

        try {
          const updated = await sql.query<{ reference: string }>(
            `update purchase_orders
                set proof_attached = true,
                    proof_digest = $2,
                    proof_object_path = $3,
                    proof_content_type = $4,
                    proof_size = $5,
                    proof_uploaded_at = now(),
                    updated_at = now()
              where reference = $1
                and user_id = $6
                and status = 'proof_ready'
              returning reference`,
            [reference, digest, key, contentType, bytes.length, userId],
          );
          if (!updated[0]) return json({ error: "order_changed" }, 409);
        } catch (error) {
          const text = error instanceof Error ? error.message : String(error);
          if (/purchase_orders_proof_digest_unique_idx|duplicate key/i.test(text)) {
            return json({ error: "proof_already_used" }, 409);
          }
          return json({ error: "persist_failed" }, 500);
        }

        return json({
          ok: true,
          digest,
          contentType,
          size: bytes.length,
        });
      },
    },
  },
});
