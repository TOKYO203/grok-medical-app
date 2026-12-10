import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import type { FicheOutlineEntry } from "./fiche-outline";

/**
 * SOMMAIRE DE LECTURE (≥ 1024 px) — une ancre par section, `aria-current`
 * mis à jour au défilement.
 *
 * Aucune dépendance : un écouteur `scroll` passive, coalescé dans une frame,
 * mesure la position des titres. Il n'y a ni `IntersectionObserver` (dont le
 * réglage de seuils se comporte différemment selon les navigateurs) ni librairie
 * de scroll-spy, ce qui garde le bundle et le comportement prévisibles.
 *
 * Les écrans < 1024 px n'affichent pas le sommaire : les sections y sont des
 * accordéons, et un sommaire flottant volerait le peu de hauteur disponible.
 */

/** Ligne de lecture : une section devient « courante » quand son titre passe dessous. */
const ACTIVE_LINE_PX = 128;

/** Marge d'arrondi en bas de page : la dernière section reste active. */
const BOTTOM_EPSILON_PX = 4;

/**
 * Ancre de section actuellement lue, ou `null` tant que rien n'est mesuré.
 * Le premier élément est actif au chargement (on lit la fiche par le haut).
 */
export function useActiveAnchor(anchors: readonly string[]): string | null {
  const anchorsKey = anchors.join("|");
  const [active, setActive] = useState<string | null>(anchors.length > 0 ? (anchors[0] ?? null) : null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const list = anchorsKey ? anchorsKey.split("|") : [];
    if (list.length === 0) return;

    let frame = 0;

    const measure = () => {
      frame = 0;
      let current: string | null = list[0] ?? null;
      for (const anchor of list) {
        const element = document.getElementById(anchor);
        if (!element) continue;
        if (element.getBoundingClientRect().top - ACTIVE_LINE_PX <= 0) current = anchor;
      }
      const scrolledToBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - BOTTOM_EPSILON_PX;
      if (scrolledToBottom) current = list[list.length - 1] ?? current;
      setActive((previous) => (previous === current ? previous : current));
    };

    const schedule = () => {
      if (frame !== 0) return;
      frame = window.requestAnimationFrame(measure);
    };

    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (frame !== 0) window.cancelAnimationFrame(frame);
    };
  }, [anchorsKey]);

  return active;
}

/**
 * Sommaire sticky. Le composant est masqué sous 1024 px par CSS (`hidden`
 * puis `lg:sticky lg:block`) : il reste monté pour garder la mesure de section
 * à jour si la fenêtre est redimensionnée.
 */
export function FicheToc({
  entries,
  label,
}: {
  entries: FicheOutlineEntry[];
  label: string;
}) {
  const active = useActiveAnchor(entries.map((entry) => entry.anchor));

  if (entries.length === 0) return null;

  return (
    <aside
      data-fiche-toc
      aria-label={label}
      className="hidden xl:sticky xl:top-6 xl:block xl:self-start"
    >
      <nav className="max-h-[calc(100dvh-3rem)] overflow-y-auto rounded-[var(--radius-lg)] bg-card/70 p-4 shadow-[var(--shadow-border)]">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-subtle">{label}</p>
        <ol className="mt-3 space-y-0.5">
          {entries.map((entry) => {
            const current = entry.anchor === active;
            return (
              <li key={entry.anchor}>
                <a
                  href={`#${entry.anchor}`}
                  aria-current={current ? "location" : undefined}
                  data-fiche-toc-link={entry.id}
                  className={cn(
                    "flex items-baseline gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-[13px] leading-snug transition-colors",
                    current
                      ? "bg-primary-soft font-medium text-primary"
                      : "text-muted hover:bg-secondary hover:text-fg",
                    // Le sommaire est le principal outil de navigation de la
                    // page : chaque entrée doit montrer où est le focus clavier.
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
            );
          })}
        </ol>
      </nav>
    </aside>
  );
}
