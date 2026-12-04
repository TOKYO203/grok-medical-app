import { useMemo } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Compass,
  Flag,
  GitBranch,
  ListTree,
  Stethoscope,
  type LucideIcon,
} from "lucide-react";
import {
  DEMARCHE_PLAN,
  demarchePart,
  demarchePartIndex,
  resolveSectionPart,
  type DemarchePartId,
} from "@/core/demarche-plan";
import type { FicheSection, RedFlag } from "@/core/demarche";
import { cn } from "@/lib/utils";
import { buildFicheOutline, type FicheOutlineEntry } from "./fiche-outline";
import { useActiveAnchor } from "./fiche-toc";

const PART_ICON: Record<DemarchePartId, LucideIcon> = {
  introduction: BookOpen,
  symptome: Stethoscope,
  gravite: AlertTriangle,
  etiologie: GitBranch,
  synthese: ListTree,
  conduite: ClipboardList,
  conclusion: Flag,
};

/**
 * Associe chaque étape du plan à la section qui la porte.
 *
 * Une fiche peut ne pas couvrir toutes les étapes (les 43 chapitres antérieurs
 * au plan n'en couvrent que quatre) : le rail affiche alors l'étape en creux,
 * sans lien mort. On renvoie aussi l'ordre réel des sections pour le sommaire.
 */
export function usePlanSections(sections: readonly FicheSection[]) {
  return useMemo(() => {
    const outline = buildFicheOutline(sections);
    const byPart = new Map<DemarchePartId, FicheOutlineEntry>();
    outline.forEach((entry, index) => {
      const section = sections[index];
      if (!section) return;
      const part = resolveSectionPart(section);
      if (part && !byPart.has(part)) byPart.set(part, entry);
    });
    return { outline, byPart };
  }, [sections]);
}

/**
 * Rail de lecture (≥ 1280 px) : le plan en sept temps, l'étape lue surlignée.
 * Le rail est un sommaire, pas une navigation d'application : chaque entrée est
 * une ancre vers la section correspondante.
 */
export function PlanRail({
  sections,
  redFlags,
}: {
  sections: readonly FicheSection[];
  redFlags?: readonly RedFlag[];
}) {
  const { outline, byPart } = usePlanSections(sections);
  const active = useActiveAnchor(outline.map((entry) => entry.anchor));
  // Les chapitres antérieurs au plan n'ont pas de `part` explicite : afficher
  // les sept étapes avec trois trous serait malhonnête. On leur rend leur
  // sommaire réel, et le plan complet est réservé aux fiches qui le portent.
  const followsPlan = sections.some((section) => section.part);

  if (!followsPlan) {
    return (
      <div className="space-y-4">
        <nav
          aria-label="Sommaire du chapitre"
          className="rounded-[var(--radius-lg)] border border-border bg-card p-4 shadow-[var(--shadow-soft)]"
        >
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">
            Dans ce chapitre
          </p>
          <ol className="mt-3 space-y-0.5">
            {outline.map((entry) => {
              const current = entry.anchor === active;
              return (
                <li key={entry.anchor}>
                  <a
                    href={`#${entry.anchor}`}
                    aria-current={current ? "location" : undefined}
                    className={cn(
                      "flex items-baseline gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-[12px] leading-snug transition-colors",
                      current
                        ? "bg-primary-soft font-medium text-primary"
                        : "text-muted hover:bg-secondary hover:text-fg",
                    )}
                  >
                    {entry.number ? (
                      <span className="font-mono text-[10px] tabular-nums opacity-70">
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
        <RedFlagsCard redFlags={redFlags} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <nav
        aria-label="Plan de la démarche"
        className="rounded-[var(--radius-lg)] border border-border bg-card p-4 shadow-[var(--shadow-soft)]"
      >
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">
          Plan de la démarche
        </p>
        <ol className="mt-3">
          {DEMARCHE_PLAN.map((part, index) => {
            const entry = byPart.get(part.id);
            const current = entry ? entry.anchor === active : false;
            const Icon = PART_ICON[part.id];
            const body = (
              <>
                <span
                  className={cn(
                    "relative z-10 mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold transition-colors",
                    current
                      ? "border-primary bg-primary text-primary-fg"
                      : entry
                        ? "border-border bg-secondary text-muted"
                        : "border-dashed border-border bg-transparent text-subtle",
                  )}
                >
                  <Icon className="size-3.5" aria-hidden />
                </span>
                <span className="min-w-0 pt-0.5">
                  <span
                    className={cn(
                      "flex items-center gap-1.5 text-[12px] font-medium leading-snug",
                      current ? "text-primary" : entry ? "text-fg" : "text-subtle",
                    )}
                  >
                    {part.numeral ? (
                      <span className="font-mono text-[10px] tabular-nums opacity-70">
                        {part.numeral}
                      </span>
                    ) : null}
                    {part.label}
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-snug text-muted">
                    {entry ? part.purpose : "Non détaillée dans cette fiche"}
                  </span>
                </span>
              </>
            );

            return (
              <li key={part.id} className="relative flex gap-3 pb-3 last:pb-0">
                {index < DEMARCHE_PLAN.length - 1 ? (
                  <span
                    aria-hidden
                    className="absolute left-3 top-7 bottom-0 w-px bg-border"
                  />
                ) : null}
                {entry ? (
                  <a
                    href={`#${entry.anchor}`}
                    aria-current={current ? "location" : undefined}
                    data-plan-link={part.id}
                    className="group flex w-full gap-3 rounded-[var(--radius-sm)] py-0.5 transition-colors hover:bg-secondary/60"
                  >
                    {body}
                  </a>
                ) : (
                  <div className="flex w-full gap-3 py-0.5 opacity-70">
                    {body}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </nav>

      <RedFlagsCard redFlags={redFlags} />

      <div className="flex items-start gap-2 rounded-[var(--radius-lg)] border border-border bg-surface-2 p-3 text-[11px] leading-snug text-muted">
        <Compass className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden />
        <p>
          Le plan suit toujours le même ordre : confirmer, peser le risque, puis chercher la
          cause. La gravité passe avant l'étiologie quand la vie est en jeu.
        </p>
      </div>
    </div>
  );
}

function RedFlagsCard({ redFlags }: { redFlags?: readonly RedFlag[] }) {
  if (!redFlags || redFlags.length === 0) return null;
  return (
    <div className="rounded-[var(--radius-lg)] border border-danger/25 bg-danger/10 p-4">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-danger">
        <AlertTriangle className="size-3.5" aria-hidden />
        Réflexes immédiats
      </p>
      <ul className="mt-2.5 space-y-2">
        {redFlags.slice(0, 4).map((flag) => (
          <li key={flag.sign} className="border-l-2 border-danger/40 pl-2.5">
            <p className="text-[12px] font-medium leading-snug text-fg">{flag.sign}</p>
            <p className="mt-0.5 text-[11px] leading-snug text-muted">{flag.action}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Bandeau compact du plan (< 1280 px) : une pastille par étape, défilement
 * horizontal, ancre directe. Il remplace le rail quand la colonne de lecture
 * n'a plus la place de l'accueillir.
 */
export function PlanStrip({ sections }: { sections: readonly FicheSection[] }) {
  const { outline, byPart } = usePlanSections(sections);
  const active = useActiveAnchor(outline.map((entry) => entry.anchor));
  if (outline.length === 0) return null;
  // Même règle que le rail : pas de plan en sept temps pour une fiche qui ne
  // le suit pas encore. Les accordéons mobiles suffisent à la navigation.
  if (!sections.some((section) => section.part)) return null;

  return (
    <nav aria-label="Plan de la démarche" className="-mx-1 overflow-x-auto pb-1">
      <ol className="flex min-w-max gap-1.5 px-1">
        {DEMARCHE_PLAN.map((part) => {
          const entry = byPart.get(part.id);
          const current = entry ? entry.anchor === active : false;
          const Icon = PART_ICON[part.id];
          const content = (
            <>
              <Icon className="size-3.5 shrink-0" aria-hidden />
              <span className="whitespace-nowrap">{part.short}</span>
              {entry ? (
                <CheckCircle2 className="size-3 shrink-0 opacity-70" aria-hidden />
              ) : null}
            </>
          );
          const className = cn(
            "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium transition-colors",
            current
              ? "border-primary bg-primary text-primary-fg"
              : entry
                ? "border-border bg-card text-muted"
                : "border-dashed border-border bg-transparent text-subtle",
          );
          return (
            <li key={part.id}>
              {entry ? (
                <a href={`#${entry.anchor}`} className={className} aria-current={current ? "location" : undefined}>
                  {content}
                </a>
              ) : (
                <span className={className}>{content}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * Rail du QCM : les étapes de la démarche décisionnelle, avec l'étape courante
 * et celles déjà franchies. C'est le repère de progression qui manquait à la
 * colonne étroite historique sur ordinateur.
 */
export function QcmStepRail({
  steps,
  current,
  summary,
}: {
  steps: readonly { id: string; title: string }[];
  /** Index de l'étape affichée ; `steps.length` quand la démarche est terminée. */
  current: number;
  /** Libellé de la vignette, rappelé sous le rail. */
  summary?: string;
}) {
  return (
    <div className="space-y-4">
      <div className="rounded-[var(--radius-lg)] border border-border bg-card p-4 shadow-[var(--shadow-soft)]">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">
            Étapes du raisonnement
          </p>
          <span className="font-mono text-[11px] tabular-nums text-subtle">
            {Math.min(current + 1, steps.length)}/{steps.length}
          </span>
        </div>
        <ol className="mt-3 space-y-0.5">
          {steps.map((step, index) => {
            const state = index < current ? "done" : index === current ? "current" : "next";
            return (
              <li
                key={step.id}
                aria-current={state === "current" ? "step" : undefined}
                className={cn(
                  "flex items-center gap-2.5 rounded-[var(--radius-sm)] px-1.5 py-1.5 text-[12px] leading-snug",
                  state === "current" && "bg-primary-soft font-medium text-primary",
                  state === "next" && "text-subtle",
                )}
              >
                <span
                  className={cn(
                    "flex size-5 shrink-0 items-center justify-center rounded-full border font-mono text-[10px] tabular-nums",
                    state === "done" && "border-primary bg-primary text-primary-fg",
                    state === "current" && "border-primary text-primary",
                    state === "next" && "border-border text-subtle",
                  )}
                >
                  {state === "done" ? (
                    <CheckCircle2 className="size-3" aria-hidden />
                  ) : (
                    index + 1
                  )}
                </span>
                <span className="min-w-0">{step.title}</span>
              </li>
            );
          })}
        </ol>
      </div>
      {summary ? (
        <div className="rounded-[var(--radius-lg)] border border-border bg-surface-2 p-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-subtle">
            La situation
          </p>
          <p className="mt-1 text-[12px] leading-relaxed text-muted">{summary}</p>
        </div>
      ) : null}
    </div>
  );
}

/** Chapeau d'une section : étape du plan, numéro, titre et résumé. */
export function SectionPlanEyebrow({ partId }: { partId: DemarchePartId }) {
  const part = demarchePart(partId);
  const Icon = PART_ICON[partId];
  const step = demarchePartIndex(partId) + 1;
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">
      <span className="flex size-5 items-center justify-center rounded-full bg-primary-soft text-primary">
        <Icon className="size-3" aria-hidden />
      </span>
      <span>
        Étape {step} sur {DEMARCHE_PLAN.length}
      </span>
      <span aria-hidden className="text-subtle/50">
        ·
      </span>
      <span className="text-subtle">{part.label}</span>
    </p>
  );
}
