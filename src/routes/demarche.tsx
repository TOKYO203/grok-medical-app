import { useMemo, useState } from "react";
import {
  createFileRoute,
  Link,
  Outlet,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock3,
  Layers,
  ListChecks,
  Network,
  Search,
  Sparkles,
} from "lucide-react";
import { Page, Shell } from "@/components/shell";
import diagnosticTopics from "@/content/data/diagnostic-topics.json";
import { DIAGNOSTIC_CASES, useCatalogVersion } from "@/content/catalog";
import { hasDemarcheContent } from "@/lib/demarches/catalog";
import { hasPathologyContent } from "@/lib/pathologies/manifest";
import { DEMARCHE_PLAN } from "@/core/demarche-plan";
import { useOptimus } from "@/state/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/demarche")({
  component: DemarchePage,
});

function normalize(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function DemarchePage() {
  // Re-render dès que le catalogue distant arrive (accès direct à l'URL).
  useCatalogVersion();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const dxDone = useOptimus((s) => s.diagnosticsCompleted);
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [specialty, setSpecialty] = useState<string>("all");

  const specialties = useMemo(() => {
    const seen = new Map<string, number>();
    for (const topic of diagnosticTopics) {
      seen.set(topic.specialty, (seen.get(topic.specialty) ?? 0) + 1);
    }
    return [...seen.entries()].sort((a, b) => a[0].localeCompare(b[0], "fr"));
  }, []);

  const visibleTopics = useMemo(() => {
    const q = normalize(query.trim());
    return diagnosticTopics.filter((t) => {
      if (specialty !== "all" && t.specialty !== specialty) return false;
      if (!q) return true;
      return (
        normalize(t.title).includes(q) ||
        normalize(t.specialty).includes(q) ||
        String(t.number).includes(q)
      );
    });
  }, [query, specialty]);

  const available = diagnosticTopics.filter(
    (t) => t.routeId && hasDemarcheContent(t.routeId),
  ).length;
  const total = diagnosticTopics.length;
  const completedCount = diagnosticTopics.filter((t) => {
    const dx = t.routeId ? DIAGNOSTIC_CASES.find((d) => d.id === t.routeId) : undefined;
    return dx ? dxDone.includes(dx.id) : false;
  }).length;
  const progress = total > 0 ? Math.round((completedCount / total) * 100) : 0;

  // /demarche est le layout parent de /demarche/$id : on laisse l'enfant prendre la main.
  if (pathname !== "/demarche" && pathname !== "/demarche/") {
    return <Outlet />;
  }

  return (
    <Shell title="Orientation diagnostique">
      <Page className="mx-auto max-w-[86rem]">
        {/* ── Hero ─────────────────────────────────────────────────────── */}
        <header className="relative overflow-hidden rounded-[var(--radius-xl)] border border-border bg-surface-2 px-5 py-6 shadow-[var(--shadow-soft)] sm:px-8 sm:py-8 lg:px-10 lg:py-9">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_120%_at_100%_0%,var(--app-primary-soft),transparent_55%)]"
          />
          <div className="relative grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-end">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">
                <Sparkles className="size-3.5" aria-hidden />
                Programme internat · raisonnement clinique
              </p>
              <h1 className="mt-2 font-display text-3xl font-medium leading-[1.05] tracking-tight sm:text-5xl">
                Orientation diagnostique
              </h1>
              <p className="mt-3 max-w-[52ch] text-sm leading-relaxed text-muted sm:text-sm">
                Du symptôme à la décision, dans l'ordre où le clinicien la prend : confirmer,
                évaluer la gravité, puis chercher la cause. Une fiche de référence par chapitre,
                organisée selon un plan unique en sept temps.
              </p>
              <dl className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-[12px] text-subtle">
                <div className="flex items-baseline gap-1.5">
                  <dt className="sr-only">Chapitres au programme</dt>
                  <dd className="font-mono text-lg tabular-nums text-fg">{total}</dd>
                  <span>chapitres</span>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <dt className="sr-only">Démarches complètes</dt>
                  <dd className="font-mono text-lg tabular-nums text-fg">{available}</dd>
                  <span>démarches complètes</span>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <dt className="sr-only">Chapitres terminés</dt>
                  <dd className="font-mono text-lg tabular-nums text-fg">{completedCount}</dd>
                  <span>terminés</span>
                </div>
              </dl>
            </div>

            <div className="rounded-[var(--radius-lg)] border border-border bg-card p-4 backdrop-blur">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">
                  Votre progression
                </p>
                <span className="font-mono text-lg tabular-nums text-fg">{progress}%</span>
              </div>
              <div
                className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary"
                role="progressbar"
                aria-valuenow={progress}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Progression du programme d'orientation diagnostique"
              >
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-500"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="mt-2 text-[12px] leading-snug text-muted">
                {completedCount === 0
                  ? "Ouvrez un chapitre pour démarrer votre première démarche."
                  : `${completedCount} chapitre${completedCount > 1 ? "s" : ""} terminé${completedCount > 1 ? "s" : ""} sur ${total}.`}
              </p>
            </div>
          </div>
        </header>

        {/* ── Corps : plan (rail) + catalogue ──────────────────────────── */}
        <div className="mt-8 grid gap-8 xl:grid-cols-[17rem_minmax(0,1fr)] xl:items-start">
          <aside className="hidden xl:block">
            <div className="sticky top-6 space-y-4">
              <PlanLegend />
              <div className="rounded-[var(--radius-lg)] border border-border bg-card p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">
                  Quatre façons de réviser
                </p>
                <ul className="mt-3 space-y-2.5 text-[12px] leading-snug text-muted">
                  <li className="flex gap-2.5">
                    <ListChecks className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                    <span>
                      <span className="font-medium text-fg">Démarche</span> — le raisonnement
                      décision par décision.
                    </span>
                  </li>
                  <li className="flex gap-2.5">
                    <BookOpen className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                    <span>
                      <span className="font-medium text-fg">Fiche</span> — la lecture de référence,
                      plan en sept temps.
                    </span>
                  </li>
                  <li className="flex gap-2.5">
                    <Layers className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                    <span>
                      <span className="font-medium text-fg">Cartes</span> — les questions à se poser
                      au chevet.
                    </span>
                  </li>
                  <li className="flex gap-2.5">
                    <Network className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                    <span>
                      <span className="font-medium text-fg">Carte mentale</span> — le tiroir des
                      causes, d'un seul regard.
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </aside>

          <section aria-labelledby="catalogue-titre" className="min-w-0">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 id="catalogue-titre" className="font-display text-xl font-medium tracking-tight">
                  Catalogue des chapitres
                </h2>
                <p className="mt-1 text-[13px] text-muted">
                  {visibleTopics.length} chapitre{visibleTopics.length > 1 ? "s" : ""}
                  {specialty !== "all" ? ` · ${specialty}` : ""}
                </p>
              </div>
              <label className="relative block w-full sm:max-w-[22rem]">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle"
                  aria-hidden
                />
                <span className="sr-only">Rechercher un chapitre</span>
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Dyspnée, hématurie, grossesse…"
                  className="h-11 w-full rounded-[var(--radius-md)] border border-border bg-card pl-10 pr-3 text-sm outline-none transition-shadow placeholder:text-subtle focus-visible:ring-2 focus-visible:ring-ring/70"
                />
              </label>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSpecialty("all")}
                aria-pressed={specialty === "all"}
                className={cn(
                  "rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors",
                  specialty === "all"
                    ? "bg-primary text-primary-fg"
                    : "bg-secondary text-muted hover:text-fg",
                )}
              >
                Toutes les spécialités
              </button>
              <label className="relative">
                <span className="sr-only">Filtrer par spécialité</span>
                <select
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  className="h-8 rounded-full border border-border bg-card pl-3 pr-8 text-[12px] font-medium text-muted outline-none transition-colors hover:text-fg focus-visible:ring-2 focus-visible:ring-ring/70"
                >
                  <option value="all">Choisir une spécialité…</option>
                  {specialties.map(([name, count]) => (
                    <option key={name} value={name}>
                      {name} ({count})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {visibleTopics.map((topic) => {
                const dx = topic.routeId
                  ? DIAGNOSTIC_CASES.find((d) => d.id === topic.routeId)
                  : undefined;
                const completed = dx ? dxDone.includes(dx.id) : false;
                const enriched = topic.routeId ? hasDemarcheContent(topic.routeId) : false;

                const inner = (
                  <>
                    <div className="flex items-start justify-between gap-3">
                      <span
                        className={cn(
                          "flex size-9 shrink-0 items-center justify-center rounded-full font-mono text-[12px] tabular-nums shadow-[var(--shadow-border)]",
                          completed
                            ? "bg-primary text-primary-fg"
                            : "bg-secondary text-muted",
                        )}
                      >
                        {completed ? (
                          <CheckCircle2 className="size-4" aria-hidden />
                        ) : (
                          topic.number
                        )}
                      </span>
                      {enriched ? (
                        <span className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-[0.12em] text-subtle">
                          <BookOpen className="size-3" aria-hidden />
                          Fiche
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-3 min-w-0 flex-1">
                      <p className="text-sm font-medium leading-snug text-fg">
                        {topic.title}
                      </p>
                      <p className="mt-1 text-[12px] leading-snug text-muted">{topic.specialty}</p>
                      {topic.programmeItemId ? (
                        <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-subtle">
                          <span className="font-mono tabular-nums">
                            Item {topic.programmeItemN} · programme officiel
                          </span>
                          {hasPathologyContent(topic.programmeItemId) ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                navigate({
                                  to: "/pathologie/$slug",
                                  params: { slug: topic.programmeItemId },
                                });
                              }}
                              className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 font-medium text-primary transition-colors hover:bg-primary/15"
                            >
                              <BookOpen className="size-3" aria-hidden />
                              Fiche
                            </button>
                          ) : null}
                        </p>
                      ) : null}
                    </div>
                    <div className="mt-4 flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "flex items-center gap-1.5 text-[11px] font-medium",
                          completed ? "text-primary" : enriched ? "text-muted" : "text-subtle",
                        )}
                      >
                        {completed ? (
                          <>
                            <CheckCircle2 className="size-3" aria-hidden />
                            Terminé
                          </>
                        ) : enriched ? (
                          <>
                            <BookOpen className="size-3" aria-hidden />
                            Démarche + fiche
                          </>
                        ) : (
                          <>
                            <Clock3 className="size-3" aria-hidden />
                            En préparation
                          </>
                        )}
                      </span>
                      {dx ? (
                        <ArrowRight
                          className="size-4 shrink-0 text-subtle transition-transform duration-150 group-hover:translate-x-0.5"
                          aria-hidden
                        />
                      ) : null}
                    </div>
                  </>
                );

                return dx ? (
                  <Link
                    key={topic.id}
                    to="/demarche/$id"
                    params={{ id: dx.id }}
                    className="group flex min-h-32 touch-manipulation flex-col rounded-[var(--radius-lg)] border border-border bg-card p-4 shadow-[var(--shadow-soft)] transition-[border-color,transform,box-shadow] duration-150 hover:-translate-y-0.5 hover:border-border-strong hover:shadow-[var(--shadow-md)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70 active:translate-y-0"
                  >
                    {inner}
                  </Link>
                ) : (
                  <div
                    key={topic.id}
                    className="flex min-h-32 flex-col rounded-[var(--radius-lg)] border border-dashed border-border bg-card/40 p-4 opacity-80"
                  >
                    {inner}
                  </div>
                );
              })}
            </div>

            {visibleTopics.length === 0 ? (
              <div className="mt-8 rounded-[var(--radius-lg)] border border-border bg-card p-8 text-center">
                <p className="text-sm text-muted">
                  Aucun chapitre ne correspond à « {query || specialty} ».
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setSpecialty("all");
                  }}
                  className="mt-3 text-sm font-medium text-primary underline-offset-4 hover:underline"
                >
                  Réinitialiser les filtres
                </button>
              </div>
            ) : null}
          </section>
        </div>
      </Page>
    </Shell>
  );
}

/** Le plan en sept temps, rappelé à gauche du catalogue. */
function PlanLegend() {
  return (
    <div className="rounded-[var(--radius-lg)] border border-border bg-card p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">
        Le plan d'une démarche
      </p>
      <ol className="mt-3 space-y-0">
        {DEMARCHE_PLAN.map((part, index) => (
          <li key={part.id} className="relative flex gap-3 pb-3 last:pb-0">
            {index < DEMARCHE_PLAN.length - 1 ? (
              <span
                aria-hidden
                className="absolute left-[11px] top-6 h-[calc(100%-1.25rem)] w-px bg-border"
              />
            ) : null}
            <span className="relative z-10 mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border border-border bg-surface-2 font-mono text-[10px] tabular-nums text-subtle">
              {index + 1}
            </span>
            <div className="min-w-0">
              <p className="text-[12px] font-medium leading-snug text-fg">
                {part.numeral ? `${part.numeral}. ` : ""}
                {part.label}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-muted">{part.purpose}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
