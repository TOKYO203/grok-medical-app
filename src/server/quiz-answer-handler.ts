/**
 * Handler HTTP de correction des QCM Premium.
 *
 * Séparé de l'adaptateur TanStack pour exercer le contrat HTTP avec de vraies
 * Request/Response en tests, sans démarrer un serveur ni dépendre du stockage.
 * Les dépendances serveur sont injectées par la route ; aucune donnée de
 * correction n'est acceptée depuis le client.
 */
export type QuizAnswerFamily = "decks" | "diagnostics";

type RateLimitDecision = {
  ok: boolean;
  remaining: number;
  resetAt: number;
};

type ContentAuth =
  | { ok: true }
  | { ok: false; reason: "missing" | "invalid" | "unconfigured" };

export type QuizAnswerDependencies = {
  rateLimitRequest: (
    request: Request,
    scope: string,
    max: number,
    windowMs: number,
  ) => Promise<RateLimitDecision>;
  retryAfterSeconds: (decision: RateLimitDecision) => number;
  authenticate: (request: Request) => Promise<ContentAuth>;
  contentUnavailableResponse: () => Response;
  unauthorizedResponse: () => Response;
  readAllProtectedAssets: (
    family: QuizAnswerFamily,
  ) => Promise<Record<string, unknown>>;
};

const ANSWERABLE_FAMILIES = new Set<string>(["decks", "diagnostics"]);
const RATE_LIMIT_MAX = 120;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const MAX_BODY_BYTES = 4 * 1024;
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

type BoundedBodyResult =
  | { kind: "ok"; text: string }
  | { kind: "too_large" }
  | { kind: "invalid" };

/** Lit le flux avec une limite en octets UTF-8 avant toute mise en mémoire complète. */
async function readBoundedRequestBody(request: Request): Promise<BoundedBodyResult> {
  if (!request.body) return { kind: "ok", text: "" };

  let reader: ReadableStreamDefaultReader<Uint8Array>;
  try {
    reader = request.body.getReader();
  } catch {
    return { kind: "invalid" };
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        return { kind: "too_large" };
      }
      chunks.push(value);
    }
  } catch {
    return { kind: "invalid" };
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // A cancelled/errored stream may already have released its reader.
    }
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return {
      kind: "ok",
      text: new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    };
  } catch {
    return { kind: "invalid" };
  }
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...headers,
    },
  });
}

/** Construit le vrai handler POST à partir des dépendances serveur. */
export function createQuizAnswerPostHandler(deps: QuizAnswerDependencies) {
  return async function handleQuizAnswer(request: Request): Promise<Response> {
    // Quota avant toute opération coûteuse ou lecture d'actif.
    const decision = await deps.rateLimitRequest(
      request,
      "quiz-answer",
      RATE_LIMIT_MAX,
      RATE_LIMIT_WINDOW_MS,
    );
    if (!decision.ok) {
      return json({ error: "rate_limited" }, 429, {
        "Retry-After": String(deps.retryAfterSeconds(decision)),
      });
    }

    // Même jeton de contenu que la lecture des catalogues protégés.
    const auth = await deps.authenticate(request);
    if (!auth.ok) {
      return auth.reason === "unconfigured"
        ? deps.contentUnavailableResponse()
        : deps.unauthorizedResponse();
    }

    const declaredHeader = request.headers.get("content-length");
    const declared = declaredHeader === null ? Number.NaN : Number(declaredHeader);
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      return json({ error: "bad_request" }, 413);
    }
    const bodyResult = await readBoundedRequestBody(request);
    if (bodyResult.kind === "too_large") return json({ error: "bad_request" }, 413);
    if (bodyResult.kind === "invalid") return json({ error: "bad_request" }, 400);
    const raw = bodyResult.text;

    type QuizAnswerBody = {
      family?: unknown;
      itemId?: unknown;
      questionId?: unknown;
      choice?: unknown;
    };
    let body: QuizAnswerBody | null = null;
    try {
      body = JSON.parse(raw || "null") as QuizAnswerBody | null;
    } catch {
      body = null;
    }

    const family = typeof body?.family === "string" ? body.family : "";
    const itemId = typeof body?.itemId === "string" ? body.itemId : "";
    const questionId = typeof body?.questionId === "string" ? body.questionId : "";
    const choice = body?.choice;
    if (
      !ANSWERABLE_FAMILIES.has(family) ||
      !ID_PATTERN.test(itemId) ||
      !ID_PATTERN.test(questionId) ||
      typeof choice !== "number" ||
      !Number.isInteger(choice) ||
      choice < 0 ||
      choice > 15
    ) {
      return json({ error: "bad_request" }, 400);
    }

    const assets = await deps.readAllProtectedAssets(family as QuizAnswerFamily);
    let item: unknown;
    for (const value of Object.values(assets)) {
      if (
        value !== null &&
        typeof value === "object" &&
        (value as { id?: unknown }).id === itemId
      ) {
        item = value;
        break;
      }
    }
    if (item === undefined || item === null || typeof item !== "object") {
      return json({ error: "not_found" }, 404);
    }

    const questions =
      family === "decks"
        ? (item as { questions?: unknown }).questions
        : (item as { steps?: unknown }).steps;
    if (!Array.isArray(questions)) return json({ error: "not_found" }, 404);

    const question = questions.find(
      (candidate) =>
        candidate !== null &&
        typeof candidate === "object" &&
        (candidate as { id?: unknown }).id === questionId,
    ) as { correct?: unknown; explanation?: unknown; sources?: unknown } | undefined;
    if (!question || typeof question.correct !== "number") {
      return json({ error: "not_found" }, 404);
    }

    return json(
      {
        correct: choice === question.correct,
        correctIndex: question.correct,
        explanation: typeof question.explanation === "string" ? question.explanation : "",
        sources: Array.isArray(question.sources) ? question.sources : [],
      },
      200,
    );
  };
}
