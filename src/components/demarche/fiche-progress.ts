/**
 * Progression de lecture d'une fiche — logique PURE (aucun React, aucun DOM).
 *
 * Mesures RELATIVES À LA FENÊTRE (`getBoundingClientRect`), et non au défilement
 * du document : la coquille de l'application peut faire défiler un conteneur
 * interne plutôt que `window`, auquel cas `window.scrollY` reste à 0 et la barre
 * ne bougerait jamais. Le rect, lui, est correct dans les deux cas.
 *
 * Convention : 0 % tant que le haut de l'article n'a pas atteint le haut de la
 * fenêtre, 100 % quand le bas de l'article touche le bas de la fenêtre. Un
 * article plus court que la fenêtre est « lu » dès qu'il est entièrement
 * visible.
 */

/** Mesures de la colonne de lecture, relatives à la fenêtre. */
export type ReadingMetrics = {
  /** `getBoundingClientRect().top` du premier titre de section (négatif une fois défilé). */
  articleTop: number;
  /** Hauteur totale de l'article (première section → bas de la dernière). */
  articleHeight: number;
  /** `window.innerHeight`. */
  viewportHeight: number;
};

/** Borne une valeur dans `[0, 1]` ; `NaN` et l'infini retombent sur 0. */
function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/**
 * Pourcentage entier (0–100) de l'article déjà parcouru.
 *
 * Le dénominateur est la distance réellement défilable (`articleHeight −
 * viewportHeight`) : atteindre le bas de l'article donne exactement 100 %, et
 * jamais 93 % parce qu'une dernière fenêtre reste à l'écran.
 */
export function readingProgressPercent(metrics: ReadingMetrics): number {
  const { articleTop, articleHeight, viewportHeight } = metrics;
  if (!Number.isFinite(articleTop) || !Number.isFinite(articleHeight)) return 0;
  if (!Number.isFinite(viewportHeight)) return 0;
  if (articleHeight <= 0 || viewportHeight <= 0) return 0;

  const articleBottom = articleTop + articleHeight;

  // Article plus court que la fenêtre : lu dès qu'il a commencé à défiler ou
  // qu'il tient entièrement à l'écran.
  if (articleHeight <= viewportHeight) {
    return articleTop < 0 || articleBottom <= viewportHeight ? 100 : 0;
  }

  const scrollableSpan = articleHeight - viewportHeight;
  const travelled = -articleTop;
  return Math.round(clamp01(travelled / scrollableSpan) * 100);
}
