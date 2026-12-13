import { useMemo, useState, type ComponentType } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight, BookMarked, BookOpen, Search } from "lucide-react";
import { SpecialtyCover } from "@/components/content/specialty-cover";
import { resolveSpecialtyVariant } from "@/components/content/specialty-variant";
import { Page, PageHeader, Shell } from "@/components/shell";
import { getDefaultProgramme, type ProgrammeItem } from "@/content/programme";
import { hasPathologyContent } from "@/lib/pathologies/manifest";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/nosographie")({ component: NosographiePage });

type DisciplineId = "medecine" | "chirurgie";

/**
 * Icônes de discipline — **SVG inline**, dessinées dans le même vocabulaire que
 * les planches de spécialité (`specialty-cover.tsx`) : trait 1,7, extrémités
 * rondes, un aplat à 0,16 pour la matière. `currentColor` uniquement, pour
 * suivre l'état actif/inactif de la carte sans variante de couleur.
 */
function StethoscopeGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true" focusable="false">
      <g
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M8 4v5.2c0 3.4 2.7 6.1 6 6.1s6-2.7 6-6.1V4" />
        <path d="M8 4H6.4M20 4h1.6" />
        <path d="M14 15.3c0 3.3 1.9 5.3 4.5 6" />
        <circle cx={21} cy={22.6} r={3.4} />
      </g>
      <circle cx={21} cy={22.6} r={1.3} fill="currentColor" fillOpacity={0.16} />
    </svg>
  );
}

function ScalpelGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true" focusable="false">
      <path
        d="M4.5 23.5 L12.7 15.7"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinecap="round"
      />
      <path
        d="M11 14.2C13.6 9.6 18.2 5.4 23.2 4.4C22.8 9.6 19 14.4 14.4 17.2Z"
        fill="currentColor"
        fillOpacity={0.16}
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
    </svg>
  );
}

const DISCIPLINES: {
  id: DisciplineId;
  label: string;
  description: string;
  icon: ComponentType<{ className?: string }>;
  tint: string;
}[] = [
  {
    id: "medecine",
    label: "Médecine",
    description: "Cardiologie, pneumologie, infectiologie, neurologie, endocrinologie…",
    icon: StethoscopeGlyph,
    tint: "from-teal-500/15 via-teal-500/5 to-transparent",
  },
  {
    id: "chirurgie",
    label: "Chirurgie spécialisée",
    description: "Orthopédie, viscéral, urologie, neurochirurgie, ORL, ophtalmologie…",
    icon: ScalpelGlyph,
    tint: "from-amber-500/15 via-amber-500/5 to-transparent",
  },
];

/**
 * Planche de spécialité : un SVG inline par spécialité (voir
 * `SpecialtyCover`). Plus aucune photo : la planche est homogène, stable et
 * n'a plus de crédits d'image à afficher. `resolveSpecialtyVariant` porte le
 * mapping libellé du référentiel → variante ; une spécialité inconnue reçoit
 * la planche générique (stéthoscope) plutôt qu'un trou visuel.
 */

function aggregateSpecialties(items: ProgrammeItem[]) {
  const map = new Map<string, { count: number; available: number }>();
  for (const item of items) {
    const entry = map.get(item.specialty) ?? { count: 0, available: 0 };
    entry.count += 1;
    if (hasPathologyContent(item.id)) entry.available += 1;
    map.set(item.specialty, entry);
  }
  return [...map.entries()]
    .map(([specialty, stats]) => ({ specialty, ...stats }))
    .sort(
      (a, b) =>
        b.available - a.available ||
        b.count - a.count ||
        a.specialty.localeCompare(b.specialty, "fr"),
    );
}

function NosographiePage() {
  const programme = getDefaultProgramme();
  const [discipline, setDiscipline] = useState<DisciplineId>("medecine");
  const [specialty, setSpecialty] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const sections = useMemo(() => programme?.sections ?? [], [programme]);
  const activeSection = sections.find((section) => section.id === discipline) ?? sections[0];
  const items = useMemo(() => activeSection?.items ?? [], [activeSection]);
  const specialties = useMemo(() => aggregateSpecialties(items), [items]);
  const normalized = query.trim().toLowerCase();
  const filteredSpecialties = useMemo(
    () =>
      normalized
        ? specialties.filter((entry) => entry.specialty.toLowerCase().includes(normalized))
        : specialties,
    [normalized, specialties],
  );
  const selected = useMemo(
    () => (specialty ? items.filter((item) => item.specialty === specialty) : []),
    [items, specialty],
  );
  const selectedStats = specialty
    ? specialties.find((entry) => entry.specialty === specialty)
    : undefined;

  const disciplineCount = (id: DisciplineId) =>
    sections.find((section) => section.id === id)?.items.length ?? 0;

  function chooseDiscipline(id: DisciplineId) {
    setDiscipline(id);
    setSpecialty(null);
    setQuery("");
  }

  function chooseSpecialty(name: string) {
    setSpecialty(name);
    setQuery("");
    requestAnimationFrame(() => {
      document.getElementById("specialite")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  return (
    <Shell title="Nosographie">
      <Page className="mx-auto max-w-6xl">
        <PageHeader
          kicker="Nosographie"
          title="Explorer la médecine"
          description="Choisis une discipline, puis une spécialité. Les fiches disponibles s’ouvrent directement ; les autres sont signalées comme à venir."
        />

        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          {DISCIPLINES.map((entry) => {
            const Icon = entry.icon;
            const active = entry.id === discipline;
            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => chooseDiscipline(entry.id)}
                aria-pressed={active}
                className={cn(
                  "group relative overflow-hidden rounded-[var(--radius-xl)] p-5 text-left shadow-[var(--shadow-border)] transition-all duration-200",
                  active
                    ? "bg-primary text-primary-fg ring-2 ring-primary/30"
                    : "bg-card text-fg ring-1 ring-border hover:-translate-y-0.5 hover:shadow-[var(--shadow-md)]",
                )}
              >
                <div
                  className={cn(
                    "pointer-events-none absolute inset-0 bg-gradient-to-br",
                    entry.tint,
                    active ? "opacity-40" : "opacity-100",
                  )}
                  aria-hidden
                />
                <div className="relative flex items-start justify-between gap-3">
                  <Icon className={cn("size-7", active ? "text-primary-fg" : "text-primary")} />
                  <span
                    className={cn(
                      "font-mono text-[11px] tabular-nums",
                      active ? "text-primary-fg/70" : "text-subtle",
                    )}
                  >
                    {disciplineCount(entry.id)} items
                  </span>
                </div>
                <p className="relative mt-4 font-display text-xl font-medium tracking-tight">{entry.label}</p>
                <p
                  className={cn(
                    "relative mt-1 text-xs leading-relaxed",
                    active ? "text-primary-fg/75" : "text-muted",
                  )}
                >
                  {entry.description}
                </p>
              </button>
            );
          })}
        </div>

        {!specialty ? (
          <section className="mt-10" aria-labelledby="specialites-titre">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-subtle">
                  {activeSection?.label ?? "Spécialités"}
                </p>
                <h2 id="specialites-titre" className="mt-1 font-display text-2xl font-medium tracking-tight">
                  {filteredSpecialties.length} spécialité{filteredSpecialties.length > 1 ? "s" : ""}
                </h2>
              </div>
              <label className="relative flex w-full max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Cardiologie, infectiologie…"
                  aria-label="Rechercher une spécialité"
                  className="h-10 w-full rounded-full bg-card pl-9 pr-4 text-sm text-fg shadow-[var(--shadow-border)] outline-none placeholder:text-subtle focus-visible:ring-2 focus-visible:ring-primary/40"
                />
              </label>
            </div>

            {filteredSpecialties.length === 0 ? (
              <p className="mt-6 rounded-[var(--radius-lg)] bg-card p-6 text-sm text-muted ring-1 ring-border">
                Aucune spécialité ne correspond à « {query} ».
              </p>
            ) : (
              <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {filteredSpecialties.map((entry) => (
                  <button
                    key={entry.specialty}
                    type="button"
                    onClick={() => chooseSpecialty(entry.specialty)}
                    className="group overflow-hidden rounded-[var(--radius-xl)] bg-card text-left shadow-[var(--shadow-border)] ring-1 ring-border transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-md)]"
                  >
                    <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden bg-paper ring-1 ring-border/60">
                      <SpecialtyCover
                        variant={resolveSpecialtyVariant(entry.specialty)}
                        decorative
                        className="h-full w-full"
                      />
                      {/* Le badge est posé sur la planche : fond papier opaque + texte
                          `paper-fg` — 16,5:1 en thème clair, 15,0:1 en thème sombre
                          (≥ 4,5:1 exigé), et 11 px pour rester lisible en carte. */}
                      <span className="absolute right-3 top-3 rounded-full bg-paper px-2 py-1 text-[11px] font-semibold leading-none text-paper-fg ring-1 ring-border">
                        {entry.available} fiche{entry.available > 1 ? "s" : ""}
                      </span>
                    </div>
                    <div className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display text-lg font-medium tracking-tight text-fg">{entry.specialty}</h3>
                        <ArrowUpRight className="mt-0.5 size-4 shrink-0 text-subtle transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden />
                      </div>
                      <p className="mt-1 text-xs text-muted">
                        {entry.count} item{entry.count > 1 ? "s" : ""} · {entry.available} fiche{entry.available > 1 ? "s" : ""}
                      </p>
                      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-secondary">
                        <div
                          className="h-full rounded-full bg-primary transition-all"
                          style={{ width: `${entry.count > 0 ? Math.round((entry.available / entry.count) * 100) : 0}%` }}
                        />
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        ) : (
          <section id="specialite" className="mt-10 scroll-mt-24" aria-labelledby="specialite-titre">
            <button
              type="button"
              onClick={() => setSpecialty(null)}
              className="inline-flex items-center gap-2 text-sm font-medium text-muted hover:text-fg"
            >
              <ArrowRight className="size-4 rotate-180" aria-hidden />
              Toutes les spécialités
            </button>
            <div className="mt-4 flex flex-wrap items-center gap-4 rounded-[var(--radius-xl)] bg-card p-5 shadow-[var(--shadow-border)] ring-1 ring-border">
              <div className="relative size-20 shrink-0 overflow-hidden rounded-2xl bg-paper ring-1 ring-border">
                <SpecialtyCover
                  variant={resolveSpecialtyVariant(specialty)}
                  decorative
                  className="h-full w-full"
                />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-subtle">
                  {activeSection?.label ?? "Spécialité"}
                </p>
                <h2 id="specialite-titre" className="font-display text-2xl font-medium tracking-tight">
                  {specialty}
                </h2>
                <p className="mt-1 text-sm text-muted">
                  {selectedStats?.count ?? selected.length} items · {selectedStats?.available ?? 0} fiche
                  {(selectedStats?.available ?? 0) > 1 ? "s" : ""}
                </p>
              </div>
            </div>

            <ul className="mt-4 divide-y divide-border overflow-hidden rounded-[var(--radius-xl)] bg-card shadow-[var(--shadow-border)] ring-1 ring-border">
              {selected.map((item) => {
                const available = hasPathologyContent(item.id);
                return (
                  <li key={`${activeSection?.id}-${item.id}`} className="flex items-center gap-3 px-4 py-3">
                    <span className="w-8 shrink-0 text-right font-mono text-xs tabular-nums text-subtle" aria-hidden>
                      {item.n}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm leading-snug text-fg">{item.title}</p>
                      <p className="mt-0.5 text-[11px] text-subtle">{item.specialty}</p>
                    </div>
                    {available ? (
                      <Link
                        to="/pathologie/$slug"
                        params={{ slug: item.id }}
                        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-primary-soft px-3 text-[11px] font-medium text-primary transition-colors hover:bg-primary/15"
                      >
                        <BookOpen className="size-3.5" aria-hidden />
                        Lire
                      </Link>
                    ) : (
                      <span className="shrink-0 rounded-full bg-secondary px-2.5 py-1 text-[10px] font-medium text-subtle">
                        À venir
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
          <div>
            <p className="text-xs text-subtle">
              {programme ? `${programme.pays} · ${programme.annee}` : "Référentiel national"}
            </p>
            <p className="mt-1 text-[11px] text-subtle">
              Illustrations : planches SVG originales Optimus (tokens de thème, sans image tierce).
            </p>
          </div>
          <Link to="/programme" className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">
            <BookMarked className="size-4" aria-hidden />
            Voir le programme officiel complet
          </Link>
        </div>
      </Page>
    </Shell>
  );
}
