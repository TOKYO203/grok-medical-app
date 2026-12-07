import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  ArrowUpRight,
  BookMarked,
  BookOpen,
  Bone,
  Brain,
  Bug,
  Droplets,
  Eye,
  Ear,
  FlaskConical,
  Microscope,
  Scissors,
  Search,
  Stethoscope,
  Wind,
} from "lucide-react";
import { Page, PageHeader, Shell } from "@/components/shell";
import { getDefaultProgramme, type ProgrammeItem } from "@/content/programme";
import { hasPathologyContent } from "@/lib/pathologies/manifest";
import { specialtyEmoji } from "@/lib/library/specialty-helpers";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/nosographie")({ component: NosographiePage });

type DisciplineId = "medecine" | "chirurgie" | "semiologie";

const DISCIPLINES: {
  id: DisciplineId;
  label: string;
  description: string;
  icon: typeof Stethoscope;
  tint: string;
}[] = [
  {
    id: "medecine",
    label: "Médecine",
    description: "Cardiologie, pneumologie, infectiologie, neurologie, endocrinologie…",
    icon: Stethoscope,
    tint: "from-teal-500/15 via-teal-500/5 to-transparent",
  },
  {
    id: "chirurgie",
    label: "Chirurgie spécialisée",
    description: "Orthopédie, viscéral, urologie, neurochirurgie, ORL, ophtalmologie…",
    icon: Scissors,
    tint: "from-amber-500/15 via-amber-500/5 to-transparent",
  },
  {
    id: "semiologie",
    label: "Sémiologie",
    description: "Les signes et syndromes transversaux, par spécialité.",
    icon: Microscope,
    tint: "from-sky-500/15 via-sky-500/5 to-transparent",
  },
];

/** Photo réelle pour la cardiologie ; les autres spécialités gardent leur illustration. */
const CARDIOLOGY_PHOTO = "/nosographie/cardiologie-heart.jpg";

/** Grande illustration de spécialité : photo réelle si disponible, sinon emoji anatomique. */
function SpecialtyArt({ specialty, compact = false }: { specialty: string; compact?: boolean }) {
  const key = specialty.toLowerCase();
  const photo = key.includes("cardio") ? CARDIOLOGY_PHOTO : null;
  if (photo) {
    return (
      <>
        <img
          src={photo}
          alt=""
          loading="lazy"
          aria-hidden
          className="absolute inset-0 h-full w-full scale-110 object-cover object-center opacity-60 blur-lg"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-black/35 via-black/5 to-transparent"
          aria-hidden
        />
        <img
          src={photo}
          alt=""
          loading="lazy"
          className="relative h-full w-full object-contain p-1 drop-shadow-md"
        />
      </>
    );
  }

  const Icon = key.includes("pneumo")
    ? Wind
    : key.includes("neuro")
      ? Brain
      : key.includes("infectio")
        ? Bug
        : key.includes("nephro")
          ? Droplets
          : key.includes("ophtalmo")
            ? Eye
            : key.includes("orl")
              ? Ear
              : key.includes("rhumato") || key.includes("ortho")
                ? Bone
                : key.includes("endocrino") || key.includes("metabol")
                  ? FlaskConical
                  : Stethoscope;

  return (
    <div className="relative flex items-center justify-center">
      <span
        className={cn(
          "select-none drop-shadow-[0_10px_18px_rgba(0,0,0,0.16)]",
          compact ? "text-5xl" : "text-6xl",
        )}
        aria-hidden
      >
        {specialtyEmoji(specialty)}
      </span>
      <Icon
        className={cn(
          "absolute -bottom-1 -right-1 rounded-full bg-card/85 p-1 text-primary shadow-sm ring-1 ring-border",
          compact ? "size-5" : "size-6",
        )}
        aria-hidden
      />
    </div>
  );
}

function tintFor(specialty: string): string {
  const key = specialty.toLowerCase();
  if (key.includes("cardio")) return "from-rose-100 via-rose-50 to-amber-50";
  if (key.includes("pneumo")) return "from-sky-100 via-sky-50 to-cyan-50";
  if (key.includes("neuro")) return "from-violet-100 via-violet-50 to-indigo-50";
  if (key.includes("infectio")) return "from-emerald-100 via-emerald-50 to-lime-50";
  if (key.includes("nephro")) return "from-amber-100 via-orange-50 to-yellow-50";
  if (key.includes("gyn") || key.includes("obst")) return "from-pink-100 via-rose-50 to-fuchsia-50";
  if (key.includes("pediat")) return "from-cyan-100 via-sky-50 to-blue-50";
  if (key.includes("hemato")) return "from-red-100 via-rose-50 to-orange-50";
  if (key.includes("gastro")) return "from-orange-100 via-amber-50 to-yellow-50";
  if (key.includes("endocrino") || key.includes("metabol")) return "from-purple-100 via-fuchsia-50 to-pink-50";
  return "from-stone-100 via-stone-50 to-amber-50";
}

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

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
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
                  <Icon className={cn("size-7", active ? "text-primary-fg" : "text-primary")} aria-hidden />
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
                    <div className={cn("relative flex h-32 items-center justify-center bg-gradient-to-br", tintFor(entry.specialty))}>
                      <SpecialtyArt specialty={entry.specialty} />
                      <span className="absolute right-3 top-3 rounded-full bg-white/75 px-2 py-0.5 text-[10px] font-semibold text-fg backdrop-blur">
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
              <div className={cn("flex size-20 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br", tintFor(specialty))}>
                <SpecialtyArt specialty={specialty} compact />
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
              Photo cardiologie :{" "}
              <a
                href="https://commons.wikimedia.org/wiki/File:Human_heart_model.jpg"
                target="_blank"
                rel="noreferrer noopener"
                className="underline underline-offset-2 hover:text-fg"
              >
                Alaa Najjar
              </a>
              ,{" "}
              <a
                href="https://creativecommons.org/licenses/by-sa/3.0/"
                target="_blank"
                rel="noreferrer noopener"
                className="underline underline-offset-2 hover:text-fg"
              >
                CC BY-SA 3.0
              </a>
              , recadrée.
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
