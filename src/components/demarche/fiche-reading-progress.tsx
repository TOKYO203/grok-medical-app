import { useEffect, useState } from "react";
import { readingProgressPercent } from "./fiche-progress";

/**
 * BARRE DE PROGRESSION DE LECTURE — filet de 3 px en haut de la fenêtre.
 *
 * Deux sorties pour un même état :
 *  • un filet purement décoratif (`aria-hidden`) : il ne prend aucune place et
 *    ne décale donc jamais la colonne de lecture ;
 *  • un `role="progressbar"` en `sr-only`, qui donne la valeur aux lecteurs
 *    d'écran sans animation ni annonce vocale intempestive.
 *
 * La mesure réutilise les ancres du sommaire : premier titre de section → bas
 * de la dernière section. Aucun `IntersectionObserver`, aucun dépendance : une
 * frame `requestAnimationFrame` coalesce les écouteurs `scroll`/`resize`, comme
 * le fait déjà `useActiveAnchor` pour le sommaire.
 */
export function FicheReadingProgress({
  anchors,
  label,
}: {
  /** Ancres DOM des sections, dans l'ordre du document. */
  anchors: readonly string[];
  /** Nom accessible de la barre (« Progression de lecture »). */
  label: string;
}) {
  const anchorsKey = anchors.join("|");
  const [percent, setPercent] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const ids = anchorsKey ? anchorsKey.split("|") : [];
    const firstId = ids[0];
    const lastId = ids[ids.length - 1];
    if (!firstId || !lastId) return;

    let frame = 0;

    const measure = () => {
      frame = 0;
      const first = document.getElementById(firstId);
      const last = document.getElementById(lastId);
      if (!first || !last) return;
      // Rectangles relatifs à la fenêtre : la coquille peut défiler un
      // conteneur interne, donc `window.scrollY` resterait à 0.
      const firstRect = first.getBoundingClientRect();
      const lastRect = last.getBoundingClientRect();
      const next = readingProgressPercent({
        articleTop: firstRect.top,
        articleHeight: lastRect.bottom - firstRect.top,
        viewportHeight: window.innerHeight,
      });
      setPercent((previous) => (previous === next ? previous : next));
    };

    const schedule = () => {
      if (frame !== 0) return;
      frame = window.requestAnimationFrame(measure);
    };

    schedule();
    // Capture : un `scroll` sur un conteneur interne ne remonte pas jusqu'à
    // `window`, mais la phase de capture depuis `document` le voit passer.
    document.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      document.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
      if (frame !== 0) window.cancelAnimationFrame(frame);
    };
  }, [anchorsKey]);

  return (
    <>
      <div
        aria-hidden
        data-fiche-progress
        className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px] print:hidden"
      >
        <div
          className="h-full bg-accent transition-[width] duration-150 ease-out motion-reduce:transition-none"
          style={{ width: `${percent}%` }}
        />
      </div>
      <p
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        data-fiche-progress-value={percent}
        className="sr-only"
      >
        {percent} %
      </p>
    </>
  );
}
