import { createFileRoute } from "@tanstack/react-router";
import { consumeGlobalBudget, rateLimitRequest, readDailyBudgetLimit, retryAfterSeconds } from "@/lib/security/rate-limit.server";
import { AIStreamBodySchema } from "@/lib/ai/schemas";
import { readAIRequestBody, AIRequestBodyError } from "@/lib/ai/request-body.server";
import {
  streamAI,
  cacheKey,
  cacheGet,
  cachePut,
  type AIRequest,
  type ChatMessage,
} from "@/lib/ai/server-ai.server";

export const Route = createFileRoute("/api/ai-stream")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // The subject is the TRUSTED client IP only. Reading `x-forwarded-for`
        // directly let a caller mint a fresh budget per request by rotating one
        // header, which left this unauthenticated, provider-billed proxy unmetered.
        const rl = await rateLimitRequest(request, "ai-stream", 20, 60_000);
        if (!rl.ok) {
          const unavailable = rl.available === false;
          return new Response(
            JSON.stringify({
              error: unavailable
                ? "Service momentanément indisponible. Réessayez plus tard."
                : "Trop de requêtes. Réessayez dans une minute.",
            }),
            {
              status: unavailable ? 503 : 429,
              headers: {
                "Content-Type": "application/json",
                "Retry-After": String(retryAfterSeconds(rl)),
              },
            },
          );
        }

        let json: unknown;
        try {
          json = await readAIRequestBody(request);
        } catch (e: unknown) {
          if (e instanceof AIRequestBodyError) {
            return new Response(JSON.stringify({ error: e.message }), {
              status: e.status,
              headers: { "Content-Type": "application/json" },
            });
          }
          return new Response(JSON.stringify({ error: "JSON invalide" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }

        const parsed = AIStreamBodySchema.safeParse(json);
        if (!parsed.success) {
          const summary = parsed.error.issues
            .map((i) => `${i.path.join(".")}: ${i.message}`)
            .join(" · ");
          console.error("[ai-stream] Zod reject:", summary);
          // Correctif audit 2026-11-26 : le détail des issues Zod (chemins de
          // schéma, contraintes internes) ne quitte plus le serveur — réponse
          // stable, sans oracle d'information, comme pour les erreurs provider.
          return new Response(
            JSON.stringify({ error: "Requête invalide." }),
            { status: 400, headers: { "Content-Type": "application/json" } },
          );
        }
        const raw = parsed.data;

        // Backward compat: accepte `{prompt}` legacy OU `{messages}` multi-turn
        const messages: ChatMessage[] =
          raw.messages && Array.isArray(raw.messages) && raw.messages.length > 0
            ? raw.messages
            : raw.prompt
              ? [{ role: "user", content: raw.prompt }]
              : [];

        if (messages.length === 0) {
          return new Response(JSON.stringify({ error: "messages manquant" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }

        const req: AIRequest = {
          messages,
          systemPrompt: raw.systemPrompt,
          temperature: raw.temperature,
        };

        const key = cacheKey(req);
        const encoder = new TextEncoder();

        const cached = cacheGet(key);
        if (cached) {
          const sse =
            `data: ${JSON.stringify({ choices: [{ delta: { content: cached } }] })}\n\n` +
            `data: [DONE]\n\n`;
          return new Response(sse, {
            headers: { "Content-Type": "text/event-stream", "X-Cache": "HIT" },
          });
        }

        // Le budget global ne compte que les générations réellement facturées :
        // après validation, quota IP et cache. Les requêtes invalides, limitées
        // ou servies depuis le cache ne consomment donc pas le quota fournisseur.
        // Plafond GLOBAL avant tout appel facturé : le quota par IP ne protège
        // pas d'une attaque distribuée, alors que ce proxy dépense la clé du
        // propriétaire. Défaut 2 000 requêtes/jour, ajustable par variable
        // d'environnement sans redéploiement de code.
        const dailyCap = readDailyBudgetLimit(process.env.AI_DAILY_REQUEST_BUDGET);
        if (dailyCap === null) {
          console.error("[ai-stream] invalid AI_DAILY_REQUEST_BUDGET configuration");
          return new Response(
            JSON.stringify({ error: "Service momentanément indisponible. Réessayez plus tard." }),
            { status: 503, headers: { "Content-Type": "application/json", "Retry-After": "60" } },
          );
        }
        const budget = await consumeGlobalBudget("ai-stream", dailyCap);
        if (!budget.ok) {
          const unavailable = budget.available === false;
          console.warn(
            unavailable
              ? "[ai-stream] budget global indisponible"
              : "[ai-stream] budget journalier épuisé",
          );
          return new Response(
            JSON.stringify({
              error: unavailable
                ? "Service momentanément indisponible. Réessayez plus tard."
                : "Service momentanément saturé. Réessayez demain.",
            }),
            {
              status: 503,
              headers: {
                "Content-Type": "application/json",
                "Retry-After": String(retryAfterSeconds(budget)),
              },
            },
          );
        }

        const stream = new ReadableStream({
          async start(controller) {
            let full = "";
            try {
              for await (const token of streamAI(req)) {
                full += token;
                controller.enqueue(
                  encoder.encode(
                    `data: ${JSON.stringify({ choices: [{ delta: { content: token } }] })}\n\n`,
                  ),
                );
              }
              cachePut(key, full);
              controller.enqueue(encoder.encode("data: [DONE]\n\n"));
            } catch (e: unknown) {
              console.error("[ai-stream] provider stream failed", e);
              // Correctif audit 2026-11-20 : le message brut du fournisseur IA n'est plus
              // exposé au client (fuite d'information : diagnostics amont). Message stable.
              const msg = "Génération temporairement indisponible. Réessayez.";
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify({ error: msg })}\n\n`),
              );
            } finally {
              controller.close();
            }
          },
        });

        return new Response(stream, {
          headers: {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache, no-transform",
            "X-Cache": "MISS",
          },
        });
      },
    },
  },
});
