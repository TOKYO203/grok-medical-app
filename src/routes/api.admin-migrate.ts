import { createFileRoute } from "@tanstack/react-router";
import { createHash, timingSafeEqual } from "node:crypto";
import { rateLimitRequest, retryAfterSeconds } from "@/lib/security/rate-limit.server";

/**
 * Migrateur opérationnel du Worker.
 *
 * Pourquoi ce endpoint existe : le `DATABASE_URL` d'exécution vit dans les
 * secrets du Worker (le secret GitHub homonyme ne résout pas depuis un runner).
 * Le déploiement pousse ce jeton, déploie, puis appelle ce endpoint pour
 * appliquer les migrations SQL **embarquées dans le build**. Il n'exécute
 * jamais de SQL fourni par l'appelant.
 *
 * Garde-fous : POST uniquement, jeton dédié comparé à temps constant, quota,
 * `MIGRATION_TOKEN` absent = refus, aucune migration hors bundle.
 */

function tokenMatches(candidate: string, expected: string): boolean {
  if (!candidate || !expected) return false;
  const a = createHash("sha256").update(candidate, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}

function json(body: unknown, status = 200, extra: HeadersInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...extra },
  });
}

/**
 * Le driver `postgres` n'accepte pas plusieurs commandes dans une requête
 * paramétrée. On exécute donc chaque instruction séparément. Les fichiers qui
 * contiennent un corps dollar-quoté (`$$ … $$`, fonctions/triggers) ne sont
 * jamais découpés : ils sont envoyés d'un bloc.
 */
function splitStatements(sql: string): string[] {
  if (/\$\w*\$/.test(sql)) return [sql];
  return sql
    .split(/;\s*(?:\r?\n|$)/)
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
}

export const Route = createFileRoute("/api/admin-migrate")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const expected = (process.env.MIGRATION_TOKEN ?? "").trim();
        if (expected.length < 24) {
          return json({ error: "migration_unavailable" }, 503);
        }
        const decision = await rateLimitRequest(request, "admin-migrate", 5, 60_000);
        if (!decision.ok) {
          return json(
            { error: "rate_limited" },
            429,
            { "Retry-After": String(retryAfterSeconds(decision)) },
          );
        }
        const provided = (request.headers.get("x-migration-token") ?? "").trim();
        if (!tokenMatches(provided, expected)) {
          return json({ error: "forbidden" }, 403);
        }

        const { getSql } = await import("@/lib/db");
        const { bundledAppMigrations } = await import("@/server/migrations-bundle.server");
        const sql = await getSql();
        await sql.query(
          `create table if not exists _migrations (
             name text primary key,
             applied_at timestamptz not null default now()
           )`,
        );
        const rows = await sql.query<{ name: string }>("select name from _migrations");
        const applied = new Set(rows.map((row) => row.name));
        const results: Array<{ name: string; applied: boolean }> = [];

        /**
         * Plancher de sécurité : les migrations antérieures à 0025 ont été
         * appliquées à la main sur la base de production, sans forcément être
         * tracées dans `_migrations`. Les rejouer pourrait échouer sur des
         * `ADD CONSTRAINT` non idempotents. On ne rejoue donc que 0025 et les
         * suivantes, qui sont écrites idempotentes.
         */
        const BASELINE = "0025_admin_audit_and_payment_proofs.sql";
        const candidates = bundledAppMigrations().filter(
          (migration) => migration.name.localeCompare(BASELINE) >= 0,
        );

        for (const migration of candidates) {
          if (applied.has(migration.name)) continue;
          try {
            for (const statement of splitStatements(migration.sql)) {
              await sql.query(statement);
            }
            await sql.query(
              "insert into _migrations (name) values ($1) on conflict (name) do nothing",
              [migration.name],
            );
            results.push({ name: migration.name, applied: true });
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            console.error("[admin-migrate] failed:", migration.name, message);
            return json(
              {
                error: "migration_failed",
                migration: migration.name,
                detail: message.slice(0, 500),
                results,
              },
              500,
            );
          }
        }

        return json({ ok: true, applied: results, pending: 0 });
      },
    },
  },
});
