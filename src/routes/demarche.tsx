import { useMemo, useState } from "react";
import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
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
import {
  ArrowUpRight,
  BookMarked,
  Stethoscope,
  Wind,
  Brain,
  Bug,
  Droplets,
  Eye,
  Ear,
  Bone,
  FlaskConical,
} from "lucide-react";
import { specialtyEmoji } from "@/lib/library/specialty-helpers";
import { cn } from "@/lib/utils";
import diagnosticTopics from "@/content/data/diagnostic-topics.json";
import { DIAGNOSTIC_CASES, useCatalogVersion } from "@/content/catalog";
import { hasDemarcheContent } from "@/lib/demarches/catalog";
import { DEMARCHE_PLAN } from "@/core/demarche-plan";
import { useOptimus } from "@/state/store";

export const Route = createFileRoute("/demarche")({
  component: DemarchePage,
});

function normalize(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/** Photos réelles, libres, par spécialité (mêmes sources libres que la Nosographie). */
const DIAGNOSTIC_PHOTOS: Record<string, string> = {
  cardiologie: "/nosographie/cardiologie-heart.jpg",
  hematologie: "/nosographie/hematologie.jpg",
  infectiologie: "/nosographie/infectiologie.jpg",
  pneumologie: "/nosographie/pneumologie.jpg",
  nephrologie: "/nosographie/nephrologie.jpg",
  urologie: "/nosographie/nephrologie.jpg",
  endocrinologie: "/nosographie/endocrinologie.jpg",
  metabolisme: "/nosographie/metabolisme.jpg",
  dermatologie: "/nosographie/dermatologie.jpg",
  pediatrie: "/nosographie/pediatrie.jpg",
  "gynécologie-obstétrique": "/nosographie/gynecologie-obstetrique.jpg",
  neurologie: "/nosographie/neurologie.jpg",
  psychiatrie: "/nosographie/psychiatrie.jpg",
  orl: "/nosographie/orl.jpg",
  rhumatologie: "/nosographie/rhumatologie.jpg",
  orthopedie: "/nosographie/orthopedie.jpg",
  "gastro-entérologie": "/nosographie/gastro-enterologie.jpg",
  urgences: "/nosographie/urgences.jpg",
  reanimation: "/nosographie/reanimation.jpg",
  ophtalmologie: "/nosographie/ophtalmologie.jpg",
  stomatologie: "/nosographie/stomatologie.jpg",
};

const PHOTO_CREDITS_DEMARCHE = [
  { name: "Cardiologie", author: "YVC Biology Department", license: "CC BY 2.0", url: "https://commons.wikimedia.org/wiki/File:Heart_Anatomy_Model_(50693707027).jpg" },
  { name: "Hématologie", author: "Rawpixel", license: "CC0", url: "https://images.rawpixel.com/editor_1024/cHJpdmF0ZS9sci9pbWFnZXMvd2Vic2l0ZS8yMDIyLTA0L3drMzI5MzAxMzYtaW1hZ2Uta3A2Y211ZWYuanBn.jpg" },
  { name: "Infectiologie", author: "Megan Mathias & J. Todd Parker", license: "CC0", url: "https://commons.wikimedia.org/wiki/File:Bacillus_anthracis_plate.jpg" },
  { name: "Pneumologie", author: "Eboelen", license: "CC0", url: "https://commons.wikimedia.org/wiki/File:3d_model_of_lungs_airways_ribs.jpg" },
  { name: "Néphrologie / Urologie", author: "Rayhana Alhour", license: "CC0", url: "https://commons.wikimedia.org/wiki/File:Kidney_anatomy_model.jpg" },
  { name: "Endocrinologie", author: "Flickr", license: "CC0", url: "https://live.staticflickr.com/751/22999942109_ffd6cbc091_b.jpg" },
  { name: "Métabolisme", author: "Flickr", license: "CC0", url: "https://live.staticflickr.com/65535/53489355703_c6bba9dc22_b.jpg" },
  { name: "Dermatologie", author: "Rawpixel", license: "CC0", url: "https://images.rawpixel.com/editor_1024/czNmcy1wcml2YXRlL3Jhd3BpeGVsX2ltYWdlcy93ZWJzaXRlX2NvbnRlbnQvbHIvd2s3NTUwNDkyMS1pbWFnZS1rcDZjMW45ay5qcGc.jpg" },
  { name: "Pédiatrie", author: "StockSnap", license: "CC0", url: "https://cdn.stocksnap.io/img-thumbs/960w/AUXJX50V26.jpg" },
  { name: "Gynécologie-Obstétrique", author: "Flickr", license: "CC0", url: "https://live.staticflickr.com/673/32152969191_35b675f608_b.jpg" },
  { name: "Neurologie", author: "Edeh Sophia", license: "CC0", url: "https://commons.wikimedia.org/wiki/File:The_Human_Brain_Model_01.jpg" },
  { name: "Psychiatrie", author: "Edeh Sophia", license: "CC0", url: "https://commons.wikimedia.org/wiki/File:The_Human_Brain_Model_02.jpg" },
  { name: "Chirurgie", author: "آرمین", license: "CC0", url: "https://commons.wikimedia.org/wiki/File:Surgical_instruments_08.JPG" },
  { name: "ORL", author: "James Heilman, MD", license: "Domaine public", url: "https://commons.wikimedia.org/wiki/File:Ophthalmoscope_Otoscope08.JPG" },
  { name: "Rhumatologie", author: "John Campbell", license: "CC BY 2.0", url: "https://commons.wikimedia.org/wiki/File:Knee_joint_1.jpg" },
  { name: "Orthopédie", author: "John Campbell", license: "CC BY 2.0", url: "https://commons.wikimedia.org/wiki/File:Hip_joint_model.jpg" },
  { name: "Gastro-entérologie", author: "Navy Medicine", license: "Domaine public", url: "https://commons.wikimedia.org/wiki/File:Technician_washes_surgical_laparoscope_-_49805896848.jpg" },
  { name: "Urgences", author: "Cpl. Eugene Clarke", license: "Domaine public", url: "https://commons.wikimedia.org/wiki/File:US_Navy_030724-M-7691C-006_Paramedics_from_Fairfax_County,_Va.,_Fire_and_Rescue_move_a_casualty_from_a_gurney_to_a_stretcher_for_transportation_to_a_local_hospital_during_Exercise_Gallant_Fox_outside_of_the_Pentagon.jpg" },
  { name: "Réanimation", author: "Blogotron", license: "CC0", url: "https://commons.wikimedia.org/wiki/File:Respirator_icu.JPG" },
  { name: "Ophtalmologie", author: "Fatimah Bello", license: "CC0", url: "https://commons.wikimedia.org/wiki/File:Ophthalmology_lamp.jpg" },
  { name: "Stomatologie", author: "Flickr", license: "Domaine public", url: "https://live.staticflickr.com/65535/51323654652_84303d2df9_b.jpg" },
];

function photoForDoc(specialty: string): string | null {
  const key = specialty.toLowerCase();
  if (key.includes("cardio")) return DIAGNOSTIC_PHOTOS.cardiologie;
  if (key.includes("hemato") || key.includes("hémat")) return DIAGNOSTIC_PHOTOS.hematologie;
  if (key.includes("infectio")) return DIAGNOSTIC_PHOTOS.infectiologie;
  if (key.includes("pneumo")) return DIAGNOSTIC_PHOTOS.pneumologie;
  if (key.includes("nephro") || key.includes("néphro") || key.includes("urolog")) return DIAGNOSTIC_PHOTOS.nephrologie;
  if (key.includes("endocrino")) return DIAGNOSTIC_PHOTOS.endocrinologie;
  if (key.includes("metabol") || key.includes("métabol")) return DIAGNOSTIC_PHOTOS.metabolisme;
  if (key.includes("dermato")) return DIAGNOSTIC_PHOTOS.dermatologie;
  if (key.includes("orthop")) return DIAGNOSTIC_PHOTOS.orthopedie;
  if (key.includes("pediat") || key.includes("pédiat")) return DIAGNOSTIC_PHOTOS.pediatrie;
  if (key.includes("gyn") || key.includes("obst")) return DIAGNOSTIC_PHOTOS["gynécologie-obstétrique"];
  if (key.includes("psychiat")) return DIAGNOSTIC_PHOTOS.psychiatrie;
  if (key.includes("neuro")) return DIAGNOSTIC_PHOTOS.neurologie;
  if (key.includes("orl")) return DIAGNOSTIC_PHOTOS.orl;
  if (key.includes("rhumato")) return DIAGNOSTIC_PHOTOS.rhumatologie;
  if (key.includes("gastro")) return DIAGNOSTIC_PHOTOS["gastro-entérologie"];
  if (key.includes("urgence")) return DIAGNOSTIC_PHOTOS.urgences;
  if (key.includes("reanimation") || key.includes("réanimation")) return DIAGNOSTIC_PHOTOS.reanimation;
  if (key.includes("ophtalmo")) return DIAGNOSTIC_PHOTOS.ophtalmologie;
  if (key.includes("stomato")) return DIAGNOSTIC_PHOTOS.stomatologie;
  if (key.includes("chirurg")) return "/nosographie/chirurgie.jpg";
  return null;
}

function tintForDoc(specialty: string): string {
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
  if (key.includes("ophtalmo")) return "from-indigo-100 via-indigo-50 to-blue-50";
  if (key.includes("orl")) return "from-amber-100 via-amber-50 to-orange-50";
  if (key.includes("psychiat")) return "from-slate-100 via-slate-50 to-zinc-50";
  return "from-stone-100 via-stone-50 to-amber-50";
}

/** Couverture d'un chapitre : photo réelle si dispo, sinon emoji + icône anatomique. */
function ChapterCover({
  specialty,
}: {
  specialty: string;
}) {
  const key = specialty.toLowerCase();
  const photo = photoForDoc(specialty);
  if (photo) {
    return (
      <>
        <img
          src={photo}
          alt=""
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover object-[50%_38%]"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-black/40 via-black/10 to-transparent"
          aria-hidden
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
          "select-none drop-shadow-[0_10px_18px_rgba(0,0,0,0.16)] transition-transform duration-200 group-hover:scale-110",
          "text-[clamp(2.5rem,5vw,4.5rem)]",
        )}
        aria-hidden
      >
        {specialtyEmoji(specialty)}
      </span>
      <Icon
        className={cn(
          "absolute -bottom-1 -right-1 rounded-full bg-card/85 p-1 text-primary shadow-sm ring-1 ring-border",
          "size-6",
        )}
        aria-hidden
      />
    </div>
  );
}

function DemarchePage() {
  // Re-render dès que le catalogue distant arrive (accès direct à l'URL).
  useCatalogVersion();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const dxDone = useOptimus((s) => s.diagnosticsCompleted);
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
                      {name}
                    </option>
                  ))}
                </select>
                {specialty !== "all" && (
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-mono text-subtle">
                    {specialties.find(([name]) => name === specialty)?.[1] ?? 0}
                  </span>
                )}
              </label>
            </div>

                          <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {visibleTopics.map((topic) => {
                const dx = topic.routeId
                  ? DIAGNOSTIC_CASES.find((d) => d.id === topic.routeId)
                  : undefined;
                const completed = dx ? dxDone.includes(dx.id) : false;
                const enriched = topic.routeId ? hasDemarcheContent(topic.routeId) : false;
                const showCover = specialty !== "all";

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
                    className={cn(
                      "group flex min-h-[14rem] touch-manipulation flex-col rounded-[var(--radius-lg)] relative overflow-hidden",
                      "border border-border bg-card shadow-[var(--shadow-soft)] transition-[border-color,transform,box-shadow] duration-150 hover:-translate-y-0.5 hover:border-border-strong hover:shadow-[var(--shadow-md)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70 active:translate-y-0",
                    )}
                  >
                    {showCover ? (
                      <div className="absolute inset-0 overflow-hidden">
                        <ChapterCover specialty={topic.specialty} />
                        <div
                          className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/25 to-transparent"
                          aria-hidden
                        />
                      </div>
                    ) : null}
                    <div className="relative flex flex-col p-4">{inner}</div>
                  </Link>
                ) : (
                  <div
                    key={topic.id}
                    className="flex min-h-[14rem] flex-col rounded-[var(--radius-lg)] relative overflow-hidden border border-dashed border-border bg-card/40 p-4 opacity-80"
                  >
                    {showCover ? (
                      <div className="absolute inset-0 overflow-hidden">
                        <ChapterCover specialty={topic.specialty} />
                        <div
                          className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/25 to-transparent"
                          aria-hidden
                        />
                      </div>
                    ) : null}
                    <div className="relative flex flex-col p-4">{inner}</div>
                  </div>
                );
              })}
            </div>

            <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
              <details className="text-[11px] text-subtle">
                <summary className="cursor-pointer select-none font-medium text-muted hover:text-fg">
                  Crédits photos ({PHOTO_CREDITS_DEMARCHE.length})
                </summary>
                <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
                  {PHOTO_CREDITS_DEMARCHE.map((credit) => (
                    <li key={credit.name}>
                      <span className="font-medium text-fg">{credit.name}</span> — " 
                      <a
                        href={credit.url}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="underline underline-offset-2 hover:text-fg"
                      >
                        {credit.author}
                      </a> — " 
                      · {credit.license}
                    </li>
                  ))}
                </ul>
              </details>
              <Link to="/programme" className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">
                <BookMarked className="size-4" aria-hidden />
                Voir le programme officiel complet
              </Link>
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
