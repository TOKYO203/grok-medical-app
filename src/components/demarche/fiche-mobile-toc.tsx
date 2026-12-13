import { useRef } from "react";
import { List } from "lucide-react";
import { cn } from "@/lib/utils";
import type { FicheOutlineEntry } from "./fiche-outline";

/**
 * SOMMAIRE INTÉGRÉ (< 1280 px) — le sommaire sticky n'existe qu'à partir de
 * `xl`. Sous ce seuil la fiche n'offrait aucun plan : on ne pouvait naviguer
 * qu'en repliant les accordéons de section.
 *
 * `<details>` natif : ouverture/fermeture au clavier gratuites, aucun état
 * React à synchroniser, et le contenu reste dans le flux (pas de calque
 * flottant qui volerait la hauteur sur mobile). Un clic sur une entrée referme
 * le panneau après le saut, sinon l'utilisateur perdrait sa cible des yeux.
 *
 * Le parent écoute `hashchange` et déplie la section visée : sur mobile une
 * section est un accordéon replié, donc l'ancre seule mènerait à un titre sans
 * contenu.
 */
export function FicheMobileToc({
  entries,
  label,
}: {
  entries: FicheOutlineEntry[];
  label: string;
}) {
  const detailsRef = useRef<HTMLDetailsElement>(null);

  if (entries.length === 0) return null;

  return (
    <details
      ref={detailsRef}
      data-fiche-mobile-toc
      className="group mt-4 overflow-hidden rounded-[var(--radius-lg)] bg-card/70 shadow-[var(--shadow-border)] xl:hidden print:hidden"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-fg">
          <List className="size-4 shrink-0 text-accent" aria-hidden />
          <span className="truncate">{label}</span>
        </span>
        <span className="shrink-0 font-mono text-[11px] tabular-nums text-subtle">
          {entries.length}
        </span>
      </summary>
      <nav
        aria-label={label}
        className="border-t border-border px-2 py-2"
        onClick={() => {
          // Le `href="#…"` a déjà déclenché le saut : on replie le plan ensuite.
          if (detailsRef.current) detailsRef.current.open = false;
        }}
      >
        <ol className="space-y-0.5">
          {entries.map((entry) => (
            <li key={entry.anchor}>
              <a
                href={`#${entry.anchor}`}
                data-fiche-mobile-toc-link={entry.id}
                className={cn(
                  "flex items-baseline gap-2 rounded-[var(--radius-sm)] px-2 py-2 text-[13px] leading-snug text-muted transition-colors",
                  "hover:bg-secondary hover:text-fg",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-card",
                )}
              >
                {entry.number ? (
                  <span aria-hidden className="font-mono text-[11px] tabular-nums opacity-70">
                    {entry.number}
                  </span>
                ) : null}
                <span className="min-w-0">{entry.title}</span>
              </a>
            </li>
          ))}
        </ol>
      </nav>
    </details>
  );
}
