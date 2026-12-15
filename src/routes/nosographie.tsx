import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  ArrowUpRight,
  Baby,
  BookMarked,
  BookOpen,
  Bone,
  Brain,
  Bug,
  ChevronRight,
  Droplet,
  Droplets,
  Eye,
  Ear,
  FlaskConical,
  HeartPulse,
  MessagesSquare,
  Salad,
  ScanFace,
  Scissors,
  Search,
  Stethoscope,
  Wind,
  type LucideIcon,
} from "lucide-react";
import { Page, PageHeader, Shell } from "@/components/shell";
import { getDefaultProgramme, type ProgrammeItem } from "@/content/programme";
import { hasPathologyContent } from "@/lib/pathologies/manifest";
import { specialtyEmoji } from "@/lib/library/specialty-helpers";
import { CHAPTERS } from "@/lib/signes/book";
import { cn } from "@/lib/utils";

/** Vues internes de la page (AXE 2) : fiches de pathologie vs livre des signes. */
type NosographieVue = "fiches" | "signes";

export const Route = createFileRoute("/nosographie")({
  /*
   * La vue active vit dans l'URL (`?vue=fiches|signes`) : un lien profond vers
   * l'onglet Signes reste partageable et le retour navigateur fonctionne.
   * Toute valeur inconnue retombe sur la vue par défaut (Fiches), sans erreur.
   */
  validateSearch: (search: Record<string, unknown>): { vue?: NosographieVue } => {
    const vue = search.vue;
    return vue === "fiches" || vue === "signes" ? { vue } : {};
  },
  component: NosographiePage,
});

type DisciplineId = "medecine" | "chirurgie";

/**
 * Teinte de fond dérivée des jetons de thème (Lot P2) : plus aucun dégradé
 * Tailwind brut (rose/teal/amber…). La teinte de base est un mélange du jeton
 * sémantique passé et de `--app-accent` (donc le réglage « Couleur d'accent »
 * du profil colore toutes les cartes), puis fondue dans `--app-card` à un
 * dosage qui garde le texte lisible par-dessus. La force du dosage reste le
 * seul discriminant de lisibilité entre spécialités.
 */
function paletteTint(token: string, strength: number): string {
  const hue = `color-mix(in oklab, var(${token}) 55%, var(--app-accent))`;
  return `linear-gradient(135deg, color-mix(in oklab, ${hue} ${strength}%, var(--app-card)) 0%, color-mix(in oklab, ${hue} ${Math.round(strength / 2)}%, var(--app-card)) 55%, var(--app-card) 100%)`;
}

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
    tint: paletteTint("--app-info", 14),
  },
  {
    id: "chirurgie",
    label: "Chirurgie spécialisée",
    description: "Orthopédie, viscéral, urologie, neurochirurgie, ORL, ophtalmologie…",
    icon: Scissors,
    tint: paletteTint("--app-gold", 14),
  },
];

/** Photos réelles, libres, par spécialité (CC0 / domaine public, sauf mention). */
const SPECIALTY_PHOTOS: Record<string, string> = {
  cardiologie: "/nosographie/cardiologie-heart.jpg",
  hematologie: "/nosographie/hematologie.jpg",
  infectiologie: "/nosographie/infectiologie.jpg",
  pneumologie: "/nosographie/pneumologie.jpg",
  nephrologie: "/nosographie/nephrologie.jpg",
  urologie: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a4/Urinary_system.jpg/1280px-Urinary_system.jpg",
  endocrinologie: "/nosographie/endocrinologie.jpg",
  metabolisme: "/nosographie/metabolisme.jpg",
  dermatologie: "/nosographie/dermatologie.jpg",
  pediatrie: "/nosographie/pediatrie.jpg",
  "gynécologie-obstétrique": "/nosographie/gynecologie-obstetrique.jpg",
  neurologie: "https://upload.wikimedia.org/wikipedia/commons/thumb/3/35/Human_Brain.jpg/1280px-Human_Brain.jpg",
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

const PHOTO_CREDITS = [
  { name: "Cardiologie", author: "YVC Biology Department", license: "CC BY 2.0", url: "https://commons.wikimedia.org/wiki/File:Heart_Anatomy_Model_(50693707027).jpg" },
  { name: "Hématologie", author: "Rawpixel", license: "CC0", url: "https://images.rawpixel.com/editor_1024/cHJpdmF0ZS9sci9pbWFnZXMvd2Vic2l0ZS8yMDIyLTA0L3drMzI5MzAxMzYtaW1hZ2Uta3A2Y211ZWYuanBn.jpg" },
  { name: "Infectiologie", author: "Megan Mathias & J. Todd Parker", license: "CC0", url: "https://commons.wikimedia.org/wiki/File:Bacillus_anthracis_plate.jpg" },
  { name: "Pneumologie", author: "Eboelen", license: "CC0", url: "https://commons.wikimedia.org/wiki/File:3d_model_of_lungs_airways_ribs.jpg" },
  { name: "Néphrologie", author: "Rayhana Alhour", license: "CC0", url: "https://commons.wikimedia.org/wiki/File:Kidney_anatomy_model.jpg" },
  { name: "Urologie", author: "Robystarm07", license: "CC0", url: "https://commons.wikimedia.org/wiki/File:Urinary_system.jpg" },
  { name: "Endocrinologie", author: "Flickr", license: "CC0", url: "https://live.staticflickr.com/751/22999942109_ffd6cbc091_b.jpg" },
  { name: "Métabolisme", author: "Flickr", license: "CC0", url: "https://live.staticflickr.com/65535/53489355703_c6bba9dc22_b.jpg" },
  { name: "Dermatologie", author: "Rawpixel", license: "CC0", url: "https://images.rawpixel.com/editor_1024/czNmcy1wcml2YXRlL3Jhd3BpeGVsX2ltYWdlcy93ZWJzaXRlX2NvbnRlbnQvbHIvd2s3NTUwNDkyMS1pbWFnZS1rcDZjMW45ay5qcGc.jpg" },
  { name: "Pédiatrie", author: "StockSnap", license: "CC0", url: "https://cdn.stocksnap.io/img-thumbs/960w/AUXJX50V26.jpg" },
  { name: "Gynécologie-Obstétrique", author: "Flickr", license: "CC0", url: "https://live.staticflickr.com/673/32152969191_35b675f608_b.jpg" },
  { name: "Neurologie", author: "Suseno", license: "Domaine public", url: "https://commons.wikimedia.org/wiki/File:Human_Brain.jpg" },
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

function photoFor(specialty: string): string | null {
  const key = specialty.toLowerCase();
  if (key.includes("cardio")) return SPECIALTY_PHOTOS.cardiologie;
  if (key.includes("hemato") || key.includes("hémat")) return SPECIALTY_PHOTOS.hematologie;
  if (key.includes("infectio")) return SPECIALTY_PHOTOS.infectiologie;
  if (key.includes("pneumo")) return SPECIALTY_PHOTOS.pneumologie;
  if (key.includes("urolog")) return SPECIALTY_PHOTOS.urologie;
  if (key.includes("nephro") || key.includes("néphro")) return SPECIALTY_PHOTOS.nephrologie;
  if (key.includes("endocrino")) return SPECIALTY_PHOTOS.endocrinologie;
  if (key.includes("metabol") || key.includes("métabol")) return SPECIALTY_PHOTOS.metabolisme;
  if (key.includes("dermato")) return SPECIALTY_PHOTOS.dermatologie;
  if (key.includes("orthop")) return SPECIALTY_PHOTOS.orthopedie;
  if (key.includes("chirurg")) return "/nosographie/chirurgie.jpg";
  if (key.includes("pediat") || key.includes("pédiat")) return SPECIALTY_PHOTOS.pediatrie;
  if (key.includes("gyn") || key.includes("obst")) return SPECIALTY_PHOTOS["gynécologie-obstétrique"];
  if (key.includes("psychiat")) return SPECIALTY_PHOTOS.psychiatrie;
  if (key.includes("neurochirurg")) return "/nosographie/chirurgie.jpg";
  if (key.includes("neuro")) return SPECIALTY_PHOTOS.neurologie;
  if (key.includes("orl")) return SPECIALTY_PHOTOS.orl;
  if (key.includes("rhumato")) return SPECIALTY_PHOTOS.rhumatologie;
  if (key.includes("gastro")) return SPECIALTY_PHOTOS["gastro-entérologie"];
  if (key.includes("urgence")) return SPECIALTY_PHOTOS.urgences;
  if (key.includes("reanimation") || key.includes("réanimation")) return SPECIALTY_PHOTOS.reanimation;
  if (key.includes("ophtalmo")) return SPECIALTY_PHOTOS.ophtalmologie;
  if (key.includes("stomato")) return SPECIALTY_PHOTOS.stomatologie;
  return null;
}

/** Grande illustration de spécialité : photo réelle si disponible, sinon emoji anatomique. */
function SpecialtyArt({ specialty, compact = false }: { specialty: string; compact?: boolean }) {
  const key = specialty.toLowerCase();
  const photo = photoFor(specialty);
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
          className="absolute inset-0 bg-gradient-to-t from-black/35 via-black/5 to-transparent"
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
          "select-none drop-shadow-[0_10px_18px_rgba(0,0,0,0.16)] transition-transform duration-200 group-hover:scale-105",
          compact ? "text-5xl" : "text-8xl",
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

/**
 * Teinte par spécialité — dérivée des jetons `--app-*` (palette utilisateur,
 * thème clair/sombre). La distinction entre spécialités vient du jeton de
 * teinte et de la force du mélange ; le dosage reste faible (≤ 26 %) pour que
 * le texte des cartes et le badge de compteur conservent leur lisibilité.
 */
function tintFor(specialty: string): string {
  const key = specialty.toLowerCase();
  if (key.includes("cardio")) return paletteTint("--app-accent", 26);
  if (key.includes("pneumo")) return paletteTint("--app-info", 24);
  if (key.includes("neuro")) return paletteTint("--app-primary", 24);
  if (key.includes("infectio")) return paletteTint("--app-success", 22);
  if (key.includes("nephro")) return paletteTint("--app-warn", 24);
  if (key.includes("gyn") || key.includes("obst")) return paletteTint("--app-gold", 26);
  if (key.includes("pediat")) return paletteTint("--app-info", 15);
  if (key.includes("hemato")) return paletteTint("--app-danger", 20);
  if (key.includes("gastro")) return paletteTint("--app-warn", 15);
  if (key.includes("endocrino") || key.includes("metabol")) return paletteTint("--app-primary", 15);
  return paletteTint("--app-accent", 12);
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

// ── AXE 2/3 — onglets internes « Fiches » / « Signes » ──────────────────────

const VUES: { id: NosographieVue; label: string; icon: LucideIcon }[] = [
  { id: "fiches", label: "Fiches", icon: BookOpen },
  { id: "signes", label: "Signes", icon: Brain },
];

const VUE_PANEL_ID: Record<NosographieVue, string> = {
  fiches: "noso-panel-fiches",
  signes: "noso-panel-signes",
};

/**
 * Barre d'onglets de TYPE (même gabarit que les pastilles de /bibliotheque :
 * `min-h-11` ≥ 44 px, pilule, état actif plein). Elle est pilotée par l'URL
 * (`?vue=`), donc un lien profond et le bouton retour restent cohérents.
 */
function VueTabs({ vue, onChange }: { vue: NosographieVue; onChange: (vue: NosographieVue) => void }) {
  const refs = useRef<Partial<Record<NosographieVue, HTMLButtonElement | null>>>({});

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const ids = VUES.map((entry) => entry.id);
    const index = ids.indexOf(vue);
    let next: NosographieVue | undefined;
    if (event.key === "ArrowRight") next = ids[(index + 1) % ids.length];
    else if (event.key === "ArrowLeft") next = ids[(index - 1 + ids.length) % ids.length];
    else if (event.key === "Home") next = ids[0];
    else if (event.key === "End") next = ids[ids.length - 1];
    if (!next) return;
    event.preventDefault();
    onChange(next);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label="Type de contenu"
      aria-orientation="horizontal"
      id="noso-tabs"
      onKeyDown={onKeyDown}
      className="mt-2 flex scroll-mt-24 flex-wrap gap-2"
    >
      {VUES.map(({ id, label, icon: Icon }) => {
        const active = id === vue;
        return (
          <button
            key={id}
            ref={(node) => {
              refs.current[id] = node;
            }}
            type="button"
            role="tab"
            id={`noso-tab-${id}`}
            aria-selected={active}
            aria-controls={VUE_PANEL_ID[id]}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(id)}
            className={cn(
              "flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:ring-offset-2 focus-visible:ring-offset-bg",
              active
                ? "bg-primary text-primary-fg shadow-[var(--shadow-soft)]"
                : "bg-card text-muted shadow-[var(--shadow-border)] hover:text-fg",
            )}
          >
            <Icon className="size-3.5" aria-hidden />
            {label}
          </button>
        );
      })}
    </div>
  );
}

/** Pictogrammes du sommaire du livre (mêmes noms que `chapters.json`). */
const CHAPTER_GLYPHS: Record<string, LucideIcon> = {
  HeartPulse,
  Wind,
  Salad,
  Brain,
  MessagesSquare,
  FlaskConical,
  Droplets,
  Bone,
  Bug,
  Droplet,
  Baby,
  Eye,
  ScanFace,
  Stethoscope,
};

/**
 * Panneau « Signes » — sommaire PUBLIC du livre Signes & Syndromes
 * (`src/content/data/signes/chapters.json` : identifiants, titres et
 * sous-titres, aucune donnée médicale). Aucun compteur n'est affiché ici : le
 * nombre de fiches réellement disponibles vient du catalogue protégé, qui n'est
 * pas chargé sur cette page — on n'annonce donc pas de chiffre inventé.
 */
function SignesPanel() {
  return (
    <div>
      <div className="mt-8 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-subtle">
            Signes &amp; Syndromes
          </p>
          <h2 className="mt-1 font-display text-2xl font-medium tracking-tight">
            {CHAPTERS.length} chapitres
          </h2>
        </div>
        <Link
          to="/signes"
          search={{ vue: "index" }}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
        >
          Index alphabétique des signes
          <ArrowUpRight className="size-4" aria-hidden />
        </Link>
      </div>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
        Le raisonnement inversé : partir du signe clinique pour remonter aux syndromes. Chaque
        chapitre s’ouvre sur une fiche lisible, une station d’entraînement et un index des signes.
      </p>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {CHAPTERS.map((chapter) => {
          const Icon = CHAPTER_GLYPHS[chapter.icon] ?? BookOpen;
          return (
            <Link
              key={chapter.id}
              to="/signes"
              search={{ chapitre: chapter.id }}
              className="group flex items-start gap-3 rounded-[var(--radius-xl)] bg-card p-4 shadow-[var(--shadow-border)] ring-1 ring-border transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-md)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                <Icon className="size-5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="optimus-kicker block text-xs uppercase tracking-[0.16em]">
                  Chapitre {chapter.order}
                </span>
                <span className="mt-0.5 block font-display text-base font-medium tracking-tight text-fg">
                  {chapter.title}
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                  {chapter.subtitle}
                </span>
              </span>
              <ChevronRight
                className="mt-1 size-4 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5"
                aria-hidden
              />
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function NosographiePage() {
  const programme = getDefaultProgramme();
  const [discipline, setDiscipline] = useState<DisciplineId>("medecine");
  const [specialty, setSpecialty] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const search = Route.useSearch();
  const navigate = useNavigate();
  const vue: NosographieVue = search.vue ?? "fiches";
  const selectVue = (next: NosographieVue) => {
    void navigate({ to: "/nosographie", search: { vue: next } });
  };
  /*
   * Changer de vue remplace un contenu long par un autre : on ramène la barre
   * d'onglets en haut de l'écran plutôt que de laisser l'utilisateur au milieu
   * d'une liste qu'il n'a pas parcourue.
   */
  const lastVue = useRef(vue);
  useEffect(() => {
    if (lastVue.current === vue) return;
    lastVue.current = vue;
    document.getElementById("noso-tabs")?.scrollIntoView({
      behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
      block: "start",
    });
  }, [vue]);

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
      document.getElementById("specialite")?.scrollIntoView({
        behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
        block: "start",
      });
    });
  }

  return (
    <Shell title="Nosographie">
      <Page className="mx-auto max-w-6xl">
        <PageHeader
          kicker="Nosographie"
          title="Explorer la médecine"
          description={
            vue === "signes"
              ? "Le sommaire des signes et syndromes : chaque chapitre ouvre les fiches, la station d’entraînement et l’index alphabétique."
              : "Choisis une discipline, puis une spécialité. Les fiches disponibles s’ouvrent directement ; les autres sont signalées comme à venir."
          }
        />

        <p className="mt-6 text-xs font-medium uppercase tracking-[0.16em] text-subtle">
          Type de contenu
        </p>
        <VueTabs vue={vue} onChange={selectVue} />

        {/*
         * Les deux panneaux restent montés : basculer sur « Signes » puis
         * revenir sur « Fiches » conserve la discipline, la spécialité choisie
         * et la recherche en cours. Seul le panneau actif est visible.
         */}
        <section
          role="tabpanel"
          id={VUE_PANEL_ID.fiches}
          aria-labelledby="noso-tab-fiches"
          tabIndex={0}
          hidden={vue !== "fiches"}
          className="focus-visible:outline-none"
        >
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
                    "pointer-events-none absolute inset-0",
                    active ? "opacity-0" : "opacity-100",
                  )}
                  style={{ background: entry.tint }}
                  aria-hidden
                />
                <div className="relative flex items-start justify-between gap-3">
                  <Icon className={cn("size-7", active ? "text-primary-fg" : "text-primary")} aria-hidden />
                  <span
                    className={cn(
                      "font-mono text-xs tabular-nums",
                      active ? "text-primary-fg" : "text-subtle",
                    )}
                  >
                    {disciplineCount(entry.id)} items
                  </span>
                </div>
                <p className="relative mt-4 font-display text-xl font-medium tracking-tight">{entry.label}</p>
                <p
                  className={cn(
                    "relative mt-1 text-xs leading-relaxed",
                    active ? "text-primary-fg" : "text-muted",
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
                <p className="text-xs font-medium uppercase tracking-[0.16em] text-subtle">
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
                  className="h-11 w-full rounded-full bg-card pl-9 pr-4 text-sm text-fg shadow-[var(--shadow-border)] outline-none placeholder:text-subtle focus-visible:ring-2 focus-visible:ring-primary"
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
                    <div
                      className="relative flex aspect-[4/3] items-center justify-center overflow-hidden"
                      style={{ background: tintFor(entry.specialty) }}
                    >
                      <SpecialtyArt specialty={entry.specialty} />
                      <span className="absolute right-3 top-3 rounded-full bg-card/90 px-2 py-0.5 text-xs font-semibold text-fg ring-1 ring-border backdrop-blur">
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
              className="inline-flex min-h-11 items-center gap-2 py-1 text-sm font-medium text-muted hover:text-fg"
            >
              <ArrowRight className="size-4 rotate-180" aria-hidden />
              Toutes les spécialités
            </button>
            <div className="mt-4 flex flex-wrap items-center gap-4 rounded-[var(--radius-xl)] bg-card p-5 shadow-[var(--shadow-border)] ring-1 ring-border">
              <div
                className="relative size-20 shrink-0 overflow-hidden rounded-2xl"
                style={{ background: tintFor(specialty) }}
              >
                <SpecialtyArt specialty={specialty} compact />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium uppercase tracking-[0.16em] text-subtle">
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
                      <p className="mt-0.5 text-xs text-subtle">{item.specialty}</p>
                    </div>
                    {available ? (
                      <Link
                        to="/pathologie/$slug"
                        params={{ slug: item.id }}
                        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-primary-soft px-3 text-xs font-medium text-primary transition-colors hover:bg-primary/15"
                      >
                        <BookOpen className="size-3.5" aria-hidden />
                        Lire
                      </Link>
                    ) : (
                      <span className="shrink-0 rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-subtle">
                        À venir
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        </section>

        <section
          role="tabpanel"
          id={VUE_PANEL_ID.signes}
          aria-labelledby="noso-tab-signes"
          tabIndex={0}
          hidden={vue !== "signes"}
          className="focus-visible:outline-none"
        >
          <SignesPanel />
        </section>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
          <div>
            <p className="text-xs text-subtle">
              {programme ? `${programme.pays} · ${programme.annee}` : "Référentiel national"}
            </p>
            <p className="mt-1 text-xs text-subtle">
              Photo cardiologie :{" "}
              <a
                href="https://commons.wikimedia.org/wiki/File:Heart_Anatomy_Model_(50693707027).jpg"
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex min-h-11 items-center py-1 underline underline-offset-2 hover:text-fg"
              >
                YVC Biology Department
              </a>
              ,{" "}
              <a
                href="https://creativecommons.org/licenses/by/2.0/"
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex min-h-11 items-center py-1 underline underline-offset-2 hover:text-fg"
              >
                CC BY 2.0
              </a>
              , via Wikimedia Commons.
            </p>
            <details className="mt-2 text-xs text-subtle">
              <summary className="cursor-pointer select-none font-medium text-muted hover:text-fg">
                {/*
                 * Le triangle de dépliage reste celui du `summary` (display
                 * list-item) : c'est le contenu interne qui porte les 44 px, ce
                 * qui agrandit la cible sans supprimer l'affordance.
                 */}
                <span className="inline-flex min-h-11 min-w-11 items-center justify-center">
                  Crédits photos ({PHOTO_CREDITS.length})
                </span>
              </summary>
              <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
                {PHOTO_CREDITS.map((credit) => (
                  <li key={credit.name} className="flex flex-wrap items-center gap-x-1">
                    <span className="font-medium text-fg">{credit.name}</span> —{" "}
                    <a
                      href={credit.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex min-h-11 min-w-11 items-center justify-center py-1 underline underline-offset-2 hover:text-fg"
                    >
                      {credit.author}
                    </a>{" "}
                    · {credit.license}
                  </li>
                ))}
              </ul>
            </details>
          </div>
          <Link
            to="/programme"
            className="inline-flex min-h-11 items-center gap-2 py-1 text-sm font-medium text-primary hover:underline"
          >
            <BookMarked className="size-4" aria-hidden />
            Voir le programme officiel complet
          </Link>
        </div>
      </Page>
    </Shell>
  );
}
