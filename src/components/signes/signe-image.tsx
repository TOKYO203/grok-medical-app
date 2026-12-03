import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Maximize2, X } from "lucide-react";
import type { SigneImage } from "@/core/signes/types";

/**
 * Illustration d'un signe clinique.
 *
 * Toute image porte sa LÉGENDE et son CRÉDIT (auteur + licence + lien Commons) :
 * c'est la contrepartie des licences CC BY / CC0 et la condition posée par la
 * charte images du dépôt. Le clic ouvre un agrandissement (utile en stage :
 * la lésion est petite).
 */
export function SigneFigure({ image }: { image: SigneImage }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <figure className="overflow-hidden rounded-[var(--radius-lg)] border border-border bg-card shadow-[var(--shadow-border)]">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group relative block w-full cursor-zoom-in bg-[color-mix(in_oklab,var(--app-fg)_6%,transparent)]"
        aria-label={`Agrandir l'illustration : ${image.alt}`}
        data-signe-image={image.src}
      >
        <img
          src={image.src}
          alt={image.alt}
          loading="lazy"
          decoding="async"
          className="mx-auto block max-h-[30rem] w-auto max-w-full object-contain transition-transform duration-500 ease-[var(--ease-out)] group-hover:scale-[1.015]"
        />
        <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-1 text-[10px] font-medium text-white opacity-0 backdrop-blur transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          <Maximize2 className="size-3" aria-hidden /> Agrandir
        </span>
      </button>
      <figcaption className="border-t border-border/70 px-4 py-3">
        <p className="text-sm leading-relaxed text-fg">{image.caption}</p>
        {image.credit ? (
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
            © {image.credit.author} · {image.credit.license} ·{" "}
            <a
              href={image.credit.sourceUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="underline decoration-dotted underline-offset-2 hover:text-fg"
            >
              Wikimedia Commons
            </a>
          </p>
        ) : null}
      </figcaption>

      {open
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label={image.alt}
              className="fixed inset-0 z-[120] flex flex-col bg-black/88 p-4 backdrop-blur-sm"
              onClick={() => setOpen(false)}
            >
              <div className="flex items-center justify-between gap-3 pb-3">
                <p className="line-clamp-2 text-sm text-white/85">{image.caption}</p>
                <button
                  type="button"
                  autoFocus
                  onClick={() => setOpen(false)}
                  className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-white/12 text-white transition-colors hover:bg-white/25"
                  aria-label="Fermer l'agrandissement"
                >
                  <X className="size-5" aria-hidden />
                </button>
              </div>
              <div className="flex min-h-0 flex-1 items-center justify-center">
                <img
                  src={image.src}
                  alt={image.alt}
                  className="max-h-full max-w-full rounded-lg object-contain"
                  onClick={(event) => event.stopPropagation()}
                />
              </div>
              <p className="pt-3 text-center text-[11px] text-white/60">
                © {image.credit?.author ?? "Auteur inconnu"} · {image.credit?.license ?? "licence ouverte"} ·{" "}
                <a
                  href={image.credit?.sourceUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="underline decoration-dotted underline-offset-2 hover:text-white"
                >
                  Wikimedia Commons
                </a>
              </p>
            </div>,
            document.body,
          )
        : null}
    </figure>
  );
}
