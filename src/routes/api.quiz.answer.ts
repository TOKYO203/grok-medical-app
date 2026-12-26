import { createFileRoute } from "@tanstack/react-router";
import { rateLimitRequest, retryAfterSeconds } from "@/lib/security/rate-limit.server";
import { readAllProtectedAssets } from "@/lib/content/protected-assets.server";
import {
  authenticate,
  contentUnavailableResponse,
  unauthorizedResponse,
} from "@/server/content-guard";
import { createQuizAnswerPostHandler } from "@/server/quiz-answer-handler";

/**
 * POST /api/quiz/answer — correction des QCM Premium côté serveur.
 *
 * Le handler HTTP est exercé avec de vraies Request/Response dans
 * quiz-answer-handler.test.ts. Cette route injecte les dépendances réelles :
 * quota, garde d'accès et actifs privés.
 */
const handleQuizAnswer = createQuizAnswerPostHandler({
  rateLimitRequest,
  retryAfterSeconds,
  authenticate,
  contentUnavailableResponse,
  unauthorizedResponse,
  readAllProtectedAssets,
});

export const Route = createFileRoute("/api/quiz/answer")({
  server: {
    handlers: {
      POST: async ({ request }) => handleQuizAnswer(request),
    },
  },
});
