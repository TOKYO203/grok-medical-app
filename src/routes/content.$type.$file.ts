import { createFileRoute } from "@tanstack/react-router";
import {
  isProtectedFamily,
  readAllProtectedAssets,
  readProtectedAsset,
} from "@/lib/content/protected-assets.server";
import { sanitizeQuizAsset } from "@/lib/content/quiz-sanitize.server";
import { pathologyEntry } from "@/lib/pathologies/manifest";
import {
  authenticate,
  contentUnavailableResponse,
  jsonResponse,
  unauthorizedResponse,
} from "@/server/content-guard";
import { createProtectedContentGetHandler } from "@/server/protected-content-handler";
import type { SigneCategory } from "@/core/signes/types";

/**
 * `/content/$type/$file` — GUICHET UNIQUE du contenu Premium.
 *
 * Les actifs vivent dans `private/content/**`, hors du dossier publié.
 * Les aperçus publics ne rendent qu'une projection sans contenu médical rédigé.
 * Toute réponse protégée exige un jeton et un cache privé.
 */

const SIGNE_CATEGORY_ORDER: SigneCategory[] = [
  "syndrome",
  "triade",
  "tetrade",
  "signe",
  "symptome",
];

function notFoundResponse(): Response {
  return jsonResponse({ error: "not_found" }, 404);
}

/** Projection publique : titre, objectif et intitulés, jamais le contenu rédigé. */
async function previewProjection(
  type: string,
  id: string,
): Promise<Record<string, unknown> | undefined> {
  if (type === "pathologies" || type === "pathologie") {
    const entry = pathologyEntry(id);
    if (!entry || entry.status !== "available") return undefined;
    const raw = await readProtectedAsset("pathologies", entry.file);
    if (!raw || typeof raw !== "object") return undefined;
    const content = raw as {
      slug?: unknown;
      title?: unknown;
      subtitle?: unknown;
      objective?: unknown;
      sections?: { title?: unknown }[];
    };
    if (typeof content.title !== "string") return undefined;
    return {
      slug: typeof content.slug === "string" ? content.slug : entry.slug,
      title: content.title,
      subtitle: typeof content.subtitle === "string" ? content.subtitle : undefined,
      objective: typeof content.objective === "string" ? content.objective : undefined,
      sectionTitles: Array.isArray(content.sections)
        ? content.sections.flatMap((section) =>
            typeof section?.title === "string" ? [section.title] : [],
          )
        : [],
      premium: true,
    };
  }

  if (type === "signes") {
    const raw = await readProtectedAsset("signes", `${id}.json`);
    if (!raw || typeof raw !== "object") return undefined;
    const item = raw as { id?: unknown; category?: unknown; question?: unknown };
    if (typeof item.id !== "string") return undefined;
    return {
      id: item.id,
      category: typeof item.category === "string" ? item.category : undefined,
      question: typeof item.question === "string" ? item.question : undefined,
      premium: true,
    };
  }

  return undefined;
}

/** Catalogue groupé des cas « Signes », dans l'ordre éditorial des catégories. */
async function buildSignesCatalog() {
  const assets = await readAllProtectedAssets("signes");
  const items = Object.values(assets).filter(
    (value): value is Record<string, unknown> =>
      value !== null && typeof value === "object" && typeof (value as { id?: unknown }).id === "string",
  );

  const rank = (value: Record<string, unknown>) => {
    const index = SIGNE_CATEGORY_ORDER.indexOf(value.category as SigneCategory);
    return index === -1 ? SIGNE_CATEGORY_ORDER.length : index;
  };

  items.sort((a, b) => {
    const byCategory = rank(a) - rank(b);
    if (byCategory !== 0) return byCategory;
    return String(a.id).localeCompare(String(b.id));
  });

  return { schemaVersion: 1, items };
}

const handleProtectedContent = createProtectedContentGetHandler({
  isProtectedFamily,
  readAllProtectedAssets,
  readProtectedAsset,
  authenticate,
  contentUnavailableResponse,
  unauthorizedResponse,
  jsonResponse,
  sanitizeQuizAsset,
  buildSignesCatalog,
});

export const Route = createFileRoute("/content/$type/$file")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const type = String(params.type ?? "");
        const file = String(params.file ?? "");

        // Aperçus publics : servis sans jeton, mais uniquement sous forme de projection.
        if (type === "previews") {
          const id = file.replace(/\.json$/, "");
          if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) return notFoundResponse();

          const preview =
            (await previewProjection("pathologies", id)) ??
            (await previewProjection("signes", id));
          if (!preview) return notFoundResponse();

          return jsonResponse(preview, 200, {
            "Cache-Control": "public, max-age=60, s-maxage=300",
          });
        }

        return handleProtectedContent(request, type, file);
      },
    },
  },
});
