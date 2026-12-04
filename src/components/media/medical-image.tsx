import { useEffect, useState, type ReactNode } from "react";
import { ImageOff, Maximize2, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type MedicalImageProps = {
  src: string;
  alt: string;
  /** Auteur / institution — attribution obligatoire. */
  source?: string;
  sourceUrl?: string;
  /** Libellé court de la licence (« CC0 », « CC-BY », « CC-BY-SA », « public-domain »). */
  license?: string;
  licenseUrl?: string;
  /** Superposition (annotations, highlight) en coordonnées % de l'image. */
  overlay?: ReactNode;
  /** Classes du cadre image (aspect ratio, hauteur max…). */
  frameClassName?: string;
  className?: string;
};

const LICENSE_LABEL: Record<string, string> = {
  CC0: "CC0 — domaine public",
  "CC-BY": "CC BY — attribution",
  "CC-BY-SA": "CC BY-SA — partage à l'identique",
  "public-domain": "Domaine public",
};

/**
 * Image médicale avec :
 *  - squelette de chargement et repli honnête si l'image est indisponible
 *    (plus de cadre noir vide) ;
 *  - attribution visible + liens licence/source (obligation légale) ;
 *  - agrandissement plein écran au clic ou au clavier (Échap pour fermer).
 *
 * Les annotations restent en pourcentage de l'image : elles suivent le redimensionnement.
 */
export function MedicalImage({
  src,
  alt,
  source,
  sourceUrl,
  license,
  licenseUrl,
  overlay,
  frameClassName,
  className,
}: MedicalImageProps) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [zoom, setZoom] = useState(false);

  useEffect(() => {
    if (!zoom) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setZoom(false);
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [zoom]);

  return (
    <figure className="min-w-0">
      <div
        className={cn(
          "relative w-full overflow-hidden rounded-[var(--radius-xl)] bg-black shadow-[var(--shadow-border)]",
          frameClassName,
        )}
      >
        {state === "loading" ? (
          <div className="absolute inset-0 animate-pulse bg-white/10" aria-hidden="true" />
        ) : null}

        {state === "error" ? (
          <div className="flex min-h-48 flex-col items-center justify-center gap-2 px-4 py-10 text-center text-sm text-white/70">
            <ImageOff className="size-6" aria-hidden="true" />
            <p>Image indisponible pour le moment.</p>
            {sourceUrl ? (
              <a
                href={sourceUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="text-white/80 underline underline-offset-2"
              >
                Ouvrir la source
              </a>
            ) : null}
          </div>
        ) : (
          <img
            src={src}
            alt={alt}
            className={cn("block w-full", className)}
            loading="lazy"
            decoding="async"
            onLoad={() => setState("ready")}
            onError={() => setState("error")}
          />
        )}

        {overlay}

        {state === "ready" ? (
          <button
            type="button"
            onClick={() => setZoom(true)}
            className="absolute right-2 top-2 z-10 inline-flex items-center gap-1 rounded-full bg-black/65 px-2.5 py-1.5 text-[11px] font-medium text-white/90 ring-1 ring-white/15 backdrop-blur transition hover:bg-black"
            aria-label="Agrandir l'image"
          >
            <Maximize2 className="size-3.5" aria-hidden="true" /> Agrandir
          </button>
        ) : null}
      </div>

      {(source || license) && (
        <figcaption className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] leading-relaxed text-subtle">
          {source ? <span>Image : {source}</span> : null}
          {license ? (
            <>
              <span aria-hidden="true">·</span>
              {licenseUrl ? (
                <a
                  href={licenseUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="underline decoration-dotted underline-offset-2 hover:text-fg"
                >
                  {LICENSE_LABEL[license] ?? license}
                </a>
              ) : (
                <span>{LICENSE_LABEL[license] ?? license}</span>
              )}
            </>
          ) : null}
          {sourceUrl ? (
            <>
              <span aria-hidden="true">·</span>
              <a
                href={sourceUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="underline decoration-dotted underline-offset-2 hover:text-fg"
              >
                source
              </a>
            </>
          ) : null}
        </figcaption>
      )}

      {zoom ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/92 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={alt}
          onClick={() => setZoom(false)}
        >
          <button
            type="button"
            onClick={() => setZoom(false)}
            className="absolute right-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/20 hover:bg-white/20"
          >
            <X className="size-4" aria-hidden="true" /> Fermer
          </button>
          <img
            src={src}
            alt={alt}
            className="max-h-[92vh] max-w-[95vw] object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      ) : null}
    </figure>
  );
}
