/**
 * Handler GET du contenu Premium, séparé de l'adaptateur TanStack.
 *
 * Il reçoit les dépendances serveur par injection afin que les tests exercent
 * le vrai contrat HTTP (requête, garde, lecture, projection et réponse) sans
 * importer les actifs privés Vite ni démarrer un serveur.
 */
export type ProtectedContentFamily =
  | "pathologies"
  | "signes"
  | "decks"
  | "cases"
  | "diagnostics"
  | "demarches"
  | "examen-clinique";

type ContentAuth =
  | { ok: true }
  | { ok: false; reason: "missing" | "invalid" | "unconfigured" };

type JsonResponse = (
  body: unknown,
  status?: number,
  headers?: Record<string, string>,
) => Response;

export type ProtectedContentDependencies = {
  isProtectedFamily: (value: string) => boolean;
  readAllProtectedAssets: (family: ProtectedContentFamily) => Promise<Record<string, unknown>>;
  readProtectedAsset: (
    family: ProtectedContentFamily,
    file: string,
  ) => Promise<unknown | undefined>;
  authenticate: (request: Request) => Promise<ContentAuth>;
  contentUnavailableResponse: () => Response;
  unauthorizedResponse: () => Response;
  jsonResponse: JsonResponse;
  sanitizeQuizAsset: (family: "decks" | "diagnostics", asset: unknown) => unknown;
  buildSignesCatalog: () => Promise<unknown>;
};

const GROUPED_FAMILIES = new Set<ProtectedContentFamily>([
  "signes",
  "decks",
  "cases",
  "diagnostics",
]);
const SERVER_SCORED_FAMILIES = new Set<ProtectedContentFamily>(["decks", "diagnostics"]);
const FILE_PATTERN = /^[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*\.json$/;

function notFoundResponse(jsonResponse: JsonResponse): Response {
  return jsonResponse({ error: "not_found" }, 404);
}

function projectAsset(
  family: ProtectedContentFamily,
  asset: unknown,
  sanitizeQuizAsset: ProtectedContentDependencies["sanitizeQuizAsset"],
): unknown {
  return SERVER_SCORED_FAMILIES.has(family)
    ? sanitizeQuizAsset(family as "decks" | "diagnostics", asset)
    : asset;
}

/** Crée le handler GET réellement appelé par la route de livraison protégée. */
export function createProtectedContentGetHandler(deps: ProtectedContentDependencies) {
  return async function handleProtectedContent(
    request: Request,
    type: string,
    file: string,
  ): Promise<Response> {
    if (!deps.isProtectedFamily(type)) return notFoundResponse(deps.jsonResponse);

    const family = type as ProtectedContentFamily;
    const isCatalog = GROUPED_FAMILIES.has(family) && file === "_catalog.json";
    if (!isCatalog && !FILE_PATTERN.test(file)) {
      return notFoundResponse(deps.jsonResponse);
    }

    // Contrôle d'accès avant toute lecture de contenu privé.
    const auth = await deps.authenticate(request);
    if (!auth.ok) {
      return auth.reason === "unconfigured"
        ? deps.contentUnavailableResponse()
        : deps.unauthorizedResponse();
    }

    if (isCatalog) {
      if (family === "signes") {
        return deps.jsonResponse(await deps.buildSignesCatalog(), 200, {
          "Cache-Control": "private, max-age=60",
        });
      }

      const assets = await deps.readAllProtectedAssets(family);
      return deps.jsonResponse(
        {
          schemaVersion: 1,
          items: Object.values(assets).map((value) =>
            projectAsset(family, value, deps.sanitizeQuizAsset),
          ),
        },
        200,
        { "Cache-Control": "private, max-age=60" },
      );
    }

    const asset = await deps.readProtectedAsset(family, file);
    if (asset === undefined) return notFoundResponse(deps.jsonResponse);

    return deps.jsonResponse(projectAsset(family, asset, deps.sanitizeQuizAsset), 200);
  };
}
