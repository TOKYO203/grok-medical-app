import { useId, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Search, SearchX, SlidersHorizontal, X } from "lucide-react";
import { ContentCard } from "@/components/content/content-card";
import { DeckSeriesCard, type DeckSeriesStepView } from "@/components/content/deck-series-card";
import { EmptyState } from "@/components/empty-state";
import { SpecialtyGroupHeader } from "@/components/content/specialty-group-header";
import { Page, PageHeader, SectionTitle, Shell } from "@/components/shell";
import { ScrollToTopButton } from "@/components/scroll-to-top";
import { buttonVariants } from "@/components/ui/button-variants";
import { deckProgressPct } from "@/core/mastery";
import { COMPETENCY_LABEL, type Competency } from "@/core/types";
import {
  buildContentIndex,
  KIND_META,
  LEVEL_LABEL,
  uniqueSorted,
  type ContentItem,
  type ContentKind,
  type ContentLevel,
} from "@/lib/library/content-index";
import {
  groupBySpecialty,
  resolveSpecialty,
  specialtyFacets,
  specialtySlug,
  DECK_ID_PREFIX,
} from "@/lib/library/specialty-helpers";
import {
  buildDeckSeriesIndex,
  type DeckSeries,
  type DeckSeriesStep,
} from "@/lib/library/deck-series";
import { listCurricula } from "@/content/curriculum";
import { seedBuiltinDecks } from "@/state/builtin-decks";
import { BUILTIN_DECKS } from "@/content/catalog";
import { useAllDecks, useOptimus } from "@/state/store";
import { cn } from "@/lib/utils";

// G51 — code-splitting : le store ne charge plus le catalogue ; cette route
// sème le cache des decks intégrés (évalué côté serveur comme côté client).
seedBuiltinDecks(BUILTIN_DECKS);

export const Route = createFileRoute("/bibliotheque")({ component: BibliothequePage });

const KIND_ORDER: ContentKind[] = ["deck", "case", "diagnostic", "tool"];
const LEVEL_ORDER: ContentLevel[] = ["intro", "intermediate", "advanced"];

function BibliothequePage() {
  const decks = useAllDecks();
  const entitlements = useOptimus((s) => s.entitlements);
  const tier = useOptimus((s) => s.profile.tier);
  const progress = useOptimus((s) => s.progress);
  const profile = useOptimus((s) => s.profile);
  const casesCompleted = useOptimus((s) => s.casesCompleted);
  const diagnosticsCompleted = useOptimus((s) => s.diagnosticsCompleted);

  const [query, setQuery] = useState("");
  const [kinds, setKinds] = useState<ContentKind[]>([]);
  const [specialty, setSpecialty] = useState<string | null>(null);
  const [level, setLevel] = useState<ContentLevel | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [competency, setCompetency] = useState<Competency | null>(null);
  const [showFilters, setShowFilters] = useState(false);

  const items = useMemo(
    () => buildContentIndex({ decks, entitlements, tier }),
    [decks, entitlements, tier],
  );

  const progressById = useMemo(() => {
    const map = new Map<string, number>();
    for (const deck of decks) {
      const pct = deckProgressPct(deck, progress[deck.id]);
      if (pct > 0) map.set(`deck:${deck.id}`, pct);
    }
    return map;
  }, [decks, progress]);

  // Spécialités « résolues » (decks mappés sur le curriculum) — un deck neuro rangé
  // sous « Clinique » dans le catalogue apparaît bien sous « Neurologie » ici.
  const specialties = useMemo(() => specialtyFacets(items), [items]);
  const years = useMemo(
    () => uniqueSorted(items.map((i) => i.year)).sort((a, b) => Number(a) - Number(b)),
    [items],
  );
  const competencies = useMemo(() => {
    const set = new Set<Competency>();
    for (const item of items) item.competencies.forEach((c) => set.add(c));
    return [...set];
  }, [items]);

  const normalized = query.trim().toLowerCase();
  const filtered = items.filter((item) => {
    if (kinds.length && !kinds.includes(item.kind)) return false;
    if (specialty && resolveSpecialty(item) !== specialty) return false;
    if (level && item.level !== level) return false;
    if (year !== null && item.year !== year) return false;
    if (competency && !item.competencies.includes(competency)) return false;
    if (normalized) {
      const haystack =
        `${item.title} ${item.subtitle} ${item.specialty} ${resolveSpecialty(item)}`.toLowerCase();
      if (!haystack.includes(normalized)) return false;
    }
    return true;
  });

  const activeFilters =
    kinds.length +
    (specialty ? 1 : 0) +
    (level ? 1 : 0) +
    (year !== null ? 1 : 0) +
    (competency ? 1 : 0);
  const accessibleCount = items.filter((i) => !i.locked).length;
  const kindCount = new Set(items.map((i) => i.kind)).size;

  /** Résultats regroupés par spécialité résolue (en-têtes collants, pattern /cas). */
  const groups = useMemo(() => groupBySpecialty(filtered, profile), [filtered, profile]);

  /**
   * Index des séries (branches du curriculum portant ≥ 2 decks) : il permet de
   * rendre les 5 strates d'une pathologie par UNE carte au lieu de cinq.
   * Construit depuis les curricula — la taxonomie reste dans une seule source.
   */
  const seriesIndex = useMemo(() => {
    const titles = new Map(decks.map((deck) => [deck.id, deck.title]));
    return buildDeckSeriesIndex(listCurricula(), titles);
  }, [decks]);

  /**
   * Unités d'affichage par spécialité : `item` (une carte) ou `series`
   * (un escalier). Le compteur de résultats doit compter des **unités**,
   * sinon on annonce 12 résultats pour 8 cartes affichées.
   */
  const groupedUnits = useMemo(
    () =>
      groups.map((group) => ({
        specialty: group.specialty,
        items: group.items,
        units: buildSeriesUnits(group.items, seriesIndex),
      })),
    [groups, seriesIndex],
  );
  const unitCount = groupedUnits.reduce((sum, group) => sum + group.units.length, 0);

  function reset() {
    setKinds([]);
    setSpecialty(null);
    setLevel(null);
    setYear(null);
    setCompetency(null);
    setQuery("");
  }

  function toggleKind(kind: ContentKind) {
    setKinds((prev) => (prev.includes(kind) ? prev.filter((k) => k !== kind) : [...prev, kind]));
  }

  /*
   * D38 — badge « Nouveau » : contenu débloqué jamais exploré par ce
   * profil. Le catalogue médical est gelé (aucune date d'ajout disponible),
   * la nouveauté se lit donc du point de vue de l'utilisateur : un deck sans
   * progression, un cas ou une démarche jamais terminée. Le Parcours
   * expose déjà le même signal via sa pilule DeckStatus.
   */
  function isNewContent(item: ContentItem): boolean {
    if (item.locked) return false;
    if (item.kind === "deck") return !progressById.has(item.id);
    const rawId = item.id.split(":")[1] ?? item.id;
    if (item.kind === "case") return !casesCompleted.includes(rawId);
    if (item.kind === "diagnostic") return !diagnosticsCompleted.includes(rawId);
    return false;
  }

  return (
    <Shell title="Bibliothèque">
      <Page>
        <ScrollToTopButton />
        <PageHeader
          kicker="Tout le contenu"
          title="Bibliothèque"
          description="Apprendre, réviser ou tester votre raisonnement : modules, cas cliniques, démarches et outils réunis, groupés par spécialité — du plus proche de votre profil au plus éloigné."
          action={
            <Link
              to="/parcours"
              data-primary-cta="true"
              className={buttonVariants({ size: "sm", className: "whitespace-nowrap" })}
            >
              Commencer par mon parcours
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          }
        />

        {/* Bandeau de statistiques — séparé par des hairlines (esprit Stripe). */}
        <div className="mt-6 flex items-stretch divide-x divide-border overflow-hidden rounded-[var(--radius-lg)] bg-bg-elevated shadow-[var(--shadow-border)]">
          <Stat label="Contenus" value={items.length} />
          <Stat label="Accessibles" value={accessibleCount} accent />
          <Stat label="Spécialités" value={specialties.length} />
          <Stat label="Types" value={kindCount} />
        </div>

        {/* Recherche + filtres (logique inchangée). */}
        <div className="mt-5 flex gap-2">
          <label className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle"
              aria-hidden
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher un sujet, une spécialité…"
              aria-label="Rechercher dans la bibliothèque"
              className="h-11 w-full rounded-[var(--radius-md)] bg-card pl-9 pr-3 text-sm text-fg shadow-[var(--shadow-border)] outline-none transition-shadow placeholder:text-subtle focus-visible:ring-2 focus-visible:ring-ring"
            />
          </label>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            className={cn(
              "relative flex h-11 items-center gap-2 rounded-[var(--radius-md)] px-3 text-sm font-medium shadow-[var(--shadow-border)] transition-colors",
              showFilters || activeFilters
                ? "bg-primary-soft text-primary"
                : "bg-card text-muted hover:text-fg",
            )}
          >
            <SlidersHorizontal className="size-4" aria-hidden />
            Filtres
            {activeFilters > 0 ? (
              <span className="flex size-5 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-fg">
                {activeFilters}
              </span>
            ) : null}
          </button>
        </div>

        {/* Type — toujours visible */}
        <div className="mt-3 -mx-5 flex gap-2 overflow-x-auto px-5 pb-1 md:mx-0 md:flex-wrap md:px-0">
          <FilterChip active={kinds.length === 0} onClick={() => setKinds([])}>
            Tout
          </FilterChip>
          {KIND_ORDER.map((kind) => (
            <FilterChip key={kind} active={kinds.includes(kind)} onClick={() => toggleKind(kind)}>
              <span aria-hidden>{KIND_META[kind].emoji}</span>
              {KIND_META[kind].label}
            </FilterChip>
          ))}
        </div>

        {showFilters ? (
          <div className="mt-3 space-y-4 rounded-[var(--radius-lg)] bg-bg-elevated p-4 shadow-[var(--shadow-border)]">
            <FilterRow label="Spécialité">
              <FilterChip active={specialty === null} onClick={() => setSpecialty(null)}>
                Toutes
              </FilterChip>
              {specialties.map((s) => (
                <FilterChip key={s} active={specialty === s} onClick={() => setSpecialty(s)}>
                  {s}
                </FilterChip>
              ))}
            </FilterRow>

            <FilterRow label="Niveau">
              <FilterChip active={level === null} onClick={() => setLevel(null)}>
                Tous
              </FilterChip>
              {LEVEL_ORDER.map((l) => (
                <FilterChip key={l} active={level === l} onClick={() => setLevel(l)}>
                  {LEVEL_LABEL[l]}
                </FilterChip>
              ))}
            </FilterRow>

            <FilterRow label="Année">
              <FilterChip active={year === null} onClick={() => setYear(null)}>
                Toutes
              </FilterChip>
              {years.map((y) => (
                <FilterChip key={y} active={year === Number(y)} onClick={() => setYear(Number(y))}>
                  {Number(y) <= 6 ? `${y}ᵉ année` : y}
                </FilterChip>
              ))}
            </FilterRow>

            <FilterRow label="Compétence">
              <FilterChip active={competency === null} onClick={() => setCompetency(null)}>
                Toutes
              </FilterChip>
              {competencies.map((c) => (
                <FilterChip key={c} active={competency === c} onClick={() => setCompetency(c)}>
                  {COMPETENCY_LABEL[c]}
                </FilterChip>
              ))}
            </FilterRow>

            {activeFilters > 0 ? (
              <button
                type="button"
                onClick={reset}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-fg"
              >
                <X className="size-3.5" aria-hidden />
                Réinitialiser les filtres
              </button>
            ) : null}
          </div>
        ) : null}

        <section className="mt-10">
          <SectionTitle
            kicker={
              activeFilters || normalized
                ? `${unitCount} résultat${unitCount > 1 ? "s" : ""}`
                : "Explorer"
            }
            title={activeFilters || normalized ? "Résultats filtrés" : "Tout le contenu"}
          />
          {groupedUnits.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="Aucun contenu ne correspond à ces critères"
              description="Essayez un autre mot-clé ou élargissez les filtres pour retrouver le catalogue complet."
              action={
                <button
                  type="button"
                  onClick={reset}
                  className="text-sm font-medium text-primary hover:underline"
                >
                  Réinitialiser la recherche
                </button>
              }
            />
          ) : (
            /*
             * Groupes de spécialité : en-tête éditorial collant + grille de cartes.
             * `gap-12 md:gap-16` = la respiration verticale entre spécialités.
             */
            <div className="flex flex-col gap-12 md:gap-16">
              {groupedUnits.map((group) => (
                <section
                  key={group.specialty}
                  id={specialtySlug(group.specialty, "bib")}
                  /*
                   * Offset d'ancrage : en-tête du Shell (56 px) + en-tête de groupe collant
                   * (mesuré ≈71 px en mobile 390×844 → ≈127 px requis). `scroll-mt-32` (128 px)
                   * en mobile ; 96 px suffisent en desktop (pas d'en-tête Shell collant).
                   */
                  className="scroll-mt-32 md:scroll-mt-24"
                >
                  {/*
                   * En-tête collant (décision validée 2026-10-10) :
                   *  - mobile  : `top-14` = hauteur de l'en-tête du Shell (h-14), l'en-tête
                   *    de groupe se colle juste dessous ;
                   *  - desktop : `md:top-2` = respiration de 8 px sous le bord supérieur
                   *    (layout sidebar, pas d'en-tête Shell collant) — wireframe validé.
                   * Ne pas repasser à `md:top-0` : l'en-tête toucherait le bord.
                   */}
                  <SpecialtyGroupHeader
                    specialty={group.specialty}
                    items={group.items}
                    progressById={progressById}
                    className="sticky top-14 z-10 -mx-5 px-5 md:-mx-10 md:top-2 md:px-10"
                  />
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {group.units.map((unit) =>
                      unit.kind === "series" ? (
                        <DeckSeriesCard
                          key={unit.series.id}
                          series={unit.series}
                          steps={unit.steps}
                          hiddenCount={unit.series.steps.length - unit.steps.length}
                          progressById={progressById}
                          isNew={isNewContent}
                          className="scroll-mt-32 md:scroll-mt-24"
                        />
                      ) : (
                        <ContentCard
                          key={unit.item.id}
                          item={unit.item}
                          progress={progressById.get(unit.item.id)}
                          className="scroll-mt-32 md:scroll-mt-24"
                          showSpecialty={false}
                          premium
                          isNew={isNewContent(unit.item)}
                        />
                      ),
                    )}
                  </div>
                </section>
              ))}
            </div>
          )}
        </section>
      </Page>
    </Shell>
  );
}

type SeriesUnit = { kind: "series"; series: DeckSeries; steps: DeckSeriesStepView[] };
type ItemUnit = { kind: "item"; item: ContentItem };
type RenderUnit = SeriesUnit | ItemUnit;

/**
 * Regroupe une liste plate d'items en unités d'affichage.
 *
 * Les decks appartenant à une série (`cardio-sca-l2` … `cardio-sca-int`) sont
 * repliés dans **une** unité `series` ; tout le reste (cas, démarches, outils,
 * decks isolés comme « Anatomie ») reste une carte simple.
 *
 * L'ordre d'apparition est conservé : la première marche rencontrée crée
 * l'unité, à sa place dans la grille.
 */
function buildSeriesUnits(
  items: ContentItem[],
  index: ReadonlyMap<string, { series: DeckSeries; step: DeckSeriesStep }>,
): RenderUnit[] {
  const units: RenderUnit[] = [];
  const openSeries = new Map<string, SeriesUnit>();

  for (const item of items) {
    if (item.kind === "deck") {
      const entry = index.get(item.id.slice(DECK_ID_PREFIX.length));
      if (entry) {
        let unit = openSeries.get(entry.series.id);
        if (!unit) {
          unit = { kind: "series", series: entry.series, steps: [] };
          openSeries.set(entry.series.id, unit);
          units.push(unit);
        }
        unit.steps.push({ step: entry.step, item });
        continue;
      }
    }
    units.push({ kind: "item", item });
  }

  return units;
}

function Stat({ label, value, accent }: { label: string; value: number; accent?: boolean }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-2 py-3 text-center">
      {/*
       * WCAG 1.4.3 — une valeur chiffrée est du texte : `--app-accent` reste
       * décoratif (filets, pastilles), la valeur prend l'or AA `text-primary`
       * (≥ 4,5:1 sur --app-bg et --app-card, verrouillé par
       * scripts/accent-palette.test.mjs).
       */}
      <p
        className={cn(
          "font-display text-xl font-medium tabular-nums md:text-2xl",
          accent ? "text-primary" : "text-fg",
        )}
      >
        {value}
      </p>
      <p className="mt-0.5 text-[10px] uppercase tracking-[0.12em] text-muted">{label}</p>
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors",
        active
          ? "bg-primary text-primary-fg shadow-[var(--shadow-soft)]"
          : "bg-card text-muted shadow-[var(--shadow-border)] hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}

/*
 * WCAG 1.3.1 — chaque rangée de filtres est un groupe nommé : l'intitulé
 * visuel devient l'`id` du groupe (`aria-labelledby`), sur le modèle déjà
 * utilisé par la page Cas. `useId` garantit un id unique entre rangées.
 */
function FilterRow({ label, children }: { label: string; children: React.ReactNode }) {
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={labelId}>
      <p
        id={labelId}
        className="mb-2 text-[11px] font-medium uppercase tracking-[0.14em] text-muted"
      >
        {label}
      </p>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 md:flex-wrap md:overflow-visible">
        {children}
      </div>
    </div>
  );
}
