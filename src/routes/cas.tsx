import { useMemo, useState } from "react";
import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { ArrowRight, RefreshCw, Search, Sparkles, X } from "lucide-react";
import ClinicalAIWidget from "@/components/ai/ClinicalAIWidget";
import { ContentCard } from "@/components/content/content-card";
import { Page, PageHeader, SectionTitle, Shell } from "@/components/shell";
import { ScrollToTopButton } from "@/components/scroll-to-top";
import { buttonVariants } from "@/components/ui/button-variants";
import { Input } from "@/components/ui/input";
import { BUILTIN_DECKS, CLINICAL_CASES, loadCatalog, useCatalog } from "@/content/catalog";
import { buildContentIndex } from "@/lib/library/content-index";
import {
  groupBySpecialty,
  resolveSpecialty,
  specialtyEmoji,
  specialtyFacets,
  specialtySlug,
} from "@/lib/library/specialty-helpers";
import { seedBuiltinDecks } from "@/state/builtin-decks";
import { useAllDecks, useOptimus } from "@/state/store";

// G51 — code-splitting : le store ne charge plus le catalogue ; cette route
// sème le cache des decks intégrés (évalué côté serveur comme côté client).
seedBuiltinDecks(BUILTIN_DECKS);

export const Route = createFileRoute("/cas")({ component: CasPage });

/** Niveaux de confiance déclarés avant révélation — ordre croissant d'assurance. */
const CALIBRATION_LEVELS = [
  { value: "hesitant", label: "Peu sûr" },
  { value: "sure", label: "Plutôt sûr" },
  { value: "certain", label: "Très sûr" },
] as const;

/** Préfixe des identifiants de cas dans l'index de contenu (`case:<id>`). */
const CASE_ID_PREFIX = "case:";

/** Recherche insensible à la casse et aux accents (épilepsie ≈ epilepsie). */
function fold(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function CasPage() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const decks = useAllDecks();
  /*
   * État RÉEL du catalogue distant (~864 Ko). Sans lui, la page affichait
   * « 0 dossier » et « Aucun dossier n'est disponible » pendant le fetch :
   * un état final faux au premier rendu. Même contrat que l'accueil
   * (`src/routes/index.tsx`) : loading → squelette, ready → contenu, error →
   * message + relance. Aucune règle d'accès n'est modifiée.
   */
  const catalog = useCatalog();
  const catalogState: "loading" | "ready" | "error" = catalog.error
    ? "error"
    : catalog.ready
      ? "ready"
      : "loading";
  const entitlements = useOptimus((s) => s.entitlements);
  const profile = useOptimus((s) => s.profile);
  const tier = profile.tier;
  const done = useOptimus((s) => s.casesCompleted);
  const caseSessions = useOptimus((s) => s.caseSessions);
  const caseHypotheses = useOptimus((s) => s.caseHypotheses);
  /** Stats de calibration : justesse déclarée, agrégée par niveau de confiance. */
  const assessedHypotheses = useMemo(
    () => caseHypotheses.filter((entry) => entry.outcome != null),
    [caseHypotheses],
  );
  const calibrationStats = useMemo(() => {
    const stats = new Map<string, { assessed: number; correct: number }>();
    for (const entry of assessedHypotheses) {
      const level = entry.confidence ?? "none";
      const current = stats.get(level) ?? { assessed: 0, correct: 0 };
      current.assessed += 1;
      if (entry.outcome === "correct") current.correct += 1;
      stats.set(level, current);
    }
    return stats;
  }, [assessedHypotheses]);
  const [query, setQuery] = useState("");
  const [specialtyFilter, setSpecialtyFilter] = useState<string | null>(null);
  /** Relance du catalogue : retour visuel réel tant que la promesse n'a pas résolu. */
  const [retrying, setRetrying] = useState(false);
  const retryCatalog = async () => {
    setRetrying(true);
    try {
      await loadCatalog();
    } finally {
      setRetrying(false);
    }
  };
  const index = useMemo(
    () => buildContentIndex({ decks, entitlements, tier, includeTools: false }),
    [decks, entitlements, tier],
  );
  const caseItems = useMemo(() => index.filter((i) => i.kind === "case"), [index]);
  const accessibleCases = caseItems.filter((i) => !i.locked);

  /**
   * Facettes de spécialité : libellés RÉSOLUS (même canonisation que le
   * regroupement), donc une facette ne peut jamais promettre un groupe vide
   * — « Gynécologie / Obstétrique » est rangée sous sa spécialité primaire.
   */
  const facets = useMemo(() => specialtyFacets(caseItems), [caseItems]);

  /**
   * Catalogue filtré pour la navigation : recherche (titre, spécialité,
   * résumé) + facette de spécialité. Les compteurs du résumé restent
   * globaux ; seules les cartes et les groupes se réduisent.
   */
  const filteredItems = useMemo(() => {
    const needle = fold(query.trim());
    return caseItems.filter((item) => {
      const matchesSpecialty = !specialtyFilter || resolveSpecialty(item) === specialtyFilter;
      const haystack = fold(`${item.title} ${item.specialty} ${item.subtitle}`);
      const matchesQuery = !needle || haystack.includes(needle);
      return matchesSpecialty && matchesQuery;
    });
  }, [caseItems, query, specialtyFilter]);

  /**
   * Dossiers regroupés par spécialité résolue, du PLUS pertinent au MOINS pertinent
   * pour le profil (matières prioritaires → année d'étude → volume de cas accessibles).
   */
  const caseGroups = useMemo(() => groupBySpecialty(filteredItems, profile), [filteredItems, profile]);
  const completedClinicalCount = CLINICAL_CASES.filter((clinical) =>
    done.includes(clinical.id),
  ).length;

  /**
   * Phase 2 — reprise : dossiers NON terminés dont une session en cours existe
   * (au moins une étape franchie). Le premier servi par la bannière « Reprendre ».
   */
  const resumableCases = useMemo(
    () =>
      CLINICAL_CASES.filter(
        (clinical) =>
          caseSessions[clinical.id] &&
          !done.includes(clinical.id) &&
          caseSessions[clinical.id].cursor > 0,
      ),
    [caseSessions, done],
  );

  if (pathname !== "/cas" && pathname !== "/cas/") {
    return <Outlet />;
  }

  return (
    <Shell title="Cas">
      <Page>
        <ScrollToTopButton />
        <PageHeader
          kicker="Raisonnement clinique"
          title="Cas cliniques"
          description="Un cas n’est pas un QCM : le dossier se révèle, puis viennent les décisions. Chaque étape entraîne le raisonnement et la conduite pratique."
        />

        {/* A11Y-8 (WCAG 1.3.1) — groupe nommé, et chaque statistique porte un
            nom accessible complet (« Dossiers : 12 ») plutôt qu'un nombre nu. */}
        <div
          className="mt-5 grid grid-cols-3 gap-2"
          role="group"
          aria-label="Progression des cas cliniques"
          aria-busy={catalogState === "loading"}
        >
          <Summary label="Dossiers" value={caseItems.length} state={catalogState} />
          <Summary label="Accessibles" value={accessibleCases.length} state={catalogState} accent />
          <Summary label="Terminés" value={completedClinicalCount} state={catalogState} />
        </div>
        {/*
         * Annonce UNE fois l'arrivée des compteurs. La région live est rendue
         * dès le départ (vide), puis son texte apparaît au passage à `ready` :
         * les lecteurs d'écran n'entendent ni « 0 dossier » ni une double
         * annonce à chaque rendu.
         */}
        <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {catalogState === "ready"
            ? `${caseItems.length} dossiers, ${accessibleCases.length} accessibles.`
            : ""}
        </p>

        {resumableCases.length > 0 ? (
          <Link
            data-cas-resume
            to="/cas/$caseId"
            params={{ caseId: resumableCases[0].id }}
            className={buttonVariants({ className: "mt-3 w-full" })}
          >
            {resumableCases.length === 1
              ? `Reprendre « ${resumableCases[0].title} »`
              : `${resumableCases.length} dossiers en cours — reprendre « ${resumableCases[0].title} »`}
            <ArrowRight className="size-4" />
          </Link>
        ) : null}
        {assessedHypotheses.length > 0 ? (
          <section
            data-cas-calibration
            className="optimus-card mt-3 p-4"
            aria-label="Vos statistiques de calibration"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
              Votre calibration · {assessedHypotheses.length} hypothèse
              {assessedHypotheses.length > 1 ? "s" : ""} évaluée
              {assessedHypotheses.length > 1 ? "s" : ""}
            </p>
            <ul className="mt-2 space-y-1.5">
              {CALIBRATION_LEVELS.map((level) => {
                const stat = calibrationStats.get(level.value);
                return (
                  <li
                    key={level.value}
                    className="flex items-center justify-between gap-2 text-xs text-muted"
                  >
                    <span>{level.label}</span>
                    <span className="font-mono tabular-nums text-fg">
                      {stat && stat.assessed > 0
                        ? `${Math.round((stat.correct / stat.assessed) * 100)} % de justesse (${stat.assessed})`
                        : "—"}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-[11px] leading-relaxed text-muted">
              Bien calibré : la justesse augmente avec la confiance. Un « très sûr » souvent
              à côté signale une surconfiance à travailler.
            </p>
          </section>
        ) : null}

        {/* Navigation du catalogue : recherche plein texte + facettes de
            spécialité. `flex-wrap` obligatoire : l'audit mobile 320 px refuse
            tout débordement horizontal, les pastilles doivent passer à la
            ligne plutôt que d'étirer la page. */}
        {catalogState === "ready" ? (
          <section className="mt-5 space-y-3" aria-label="Recherche et filtres des cas cliniques">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
                aria-hidden
              />
              <Input
                data-cas-search
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Rechercher un dossier, une spécialité…"
                aria-label="Rechercher un cas clinique"
                className="pl-9 pr-12"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Effacer la recherche de dossiers"
                  className="absolute right-0 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-muted transition-colors hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                >
                  <X className="size-4" aria-hidden />
                </button>
              ) : null}
            </div>
            <div
              className="flex flex-wrap gap-2"
              role="group"
              aria-label="Filtrer par spécialité"
              data-cas-specialty-filters
            >
              <FilterChip
                label="Toutes"
                count={caseItems.length}
                active={specialtyFilter === null}
                onClick={() => setSpecialtyFilter(null)}
              />
              {facets.map((specialty) => (
                <FilterChip
                  key={specialty}
                  label={specialty}
                  count={caseItems.filter((item) => resolveSpecialty(item) === specialty).length}
                  active={specialtyFilter === specialty}
                  onClick={() =>
                    setSpecialtyFilter(specialtyFilter === specialty ? null : specialty)
                  }
                />
              ))}
            </div>
          </section>
        ) : catalogState === "loading" ? (
          /* Squelette des filtres : pendant le fetch, les facettes seraient
             vides (« Toutes 0 ») — on montre la place, pas un compte faux. */
          <div className="mt-5 space-y-3" aria-hidden="true">
            <div className="optimus-skeleton h-11 w-full rounded-[var(--radius-md)]" />
            <div className="flex flex-wrap gap-2">
              <div className="optimus-skeleton h-11 w-24 rounded-full" />
              <div className="optimus-skeleton h-11 w-28 rounded-full" />
              <div className="optimus-skeleton h-11 w-24 rounded-full" />
              <div className="optimus-skeleton h-11 w-32 rounded-full" />
              <div className="optimus-skeleton h-11 w-24 rounded-full" />
            </div>
          </div>
        ) : null}

        <section className="mt-8" aria-busy={catalogState === "loading"}>
          <SectionTitle
            kicker="Entraînement clinique"
            title="Dossiers progressifs"
            /* L'action est masquée en mobile : elle comprimait le titre et le
               kicker sur deux lignes à 390 px. L'information n'est pas perdue,
               elle descend dans la ligne descriptive ci-dessous (`sm:hidden`),
               donc jamais annoncée deux fois (display:none). */
            action={<span className="hidden text-xs text-muted sm:inline">Récompense : XP + Maîtrise clinique</span>}
          />
          <p className="-mt-2 mb-3 text-xs text-muted">
            Regroupés par spécialité, du plus proche de votre profil au plus éloigné.
            <span className="sm:hidden"> Récompense : XP + Maîtrise clinique.</span>
          </p>

          {catalogState === "loading" ? (
            <CaseListSkeleton />
          ) : catalogState === "error" ? (
            /* Échec définitif : on le dit et on propose une relance réelle
               (`loadCatalog` repart d'un état propre). Jamais « 0 dossier ». */
            <div
              className="optimus-card p-5"
              data-catalog-state="error"
            >
              <p className="text-sm font-medium">Dossiers indisponibles</p>
              <p className="mt-1 text-sm leading-relaxed text-muted" role="status">
                Ta progression est intacte. Vérifie ta connexion, puis réessaie.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void retryCatalog()}
                  disabled={retrying}
                  aria-busy={retrying}
                  className={buttonVariants({ variant: "secondary" })}
                >
                  <RefreshCw className={`size-4 ${retrying ? "animate-spin" : ""}`} aria-hidden />
                  {retrying ? "Chargement…" : "Réessayer"}
                </button>
                <Link to="/bibliotheque" className={buttonVariants({ variant: "secondary" })}>
                  Bibliothèque
                </Link>
              </div>
            </div>
          ) : caseGroups.length === 0 ? (
            <div className="optimus-card p-6 text-center">
              <p className="text-sm text-muted">
                {query.trim() || specialtyFilter
                  ? `Aucun dossier ne correspond à « ${query.trim() || specialtyFilter} ».`
                  : "Aucun dossier n’est disponible pour le moment."}
              </p>
              {query.trim() || specialtyFilter ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setSpecialtyFilter(null);
                  }}
                  className="mt-2 inline-flex min-h-11 items-center px-2 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                >
                  Réinitialiser la recherche
                </button>
              ) : null}
            </div>
          ) : (
            <div className="space-y-2">
              {caseGroups.map((group) => {
                const completed = group.items.filter((item) =>
                  done.includes(item.id.slice(CASE_ID_PREFIX.length)),
                ).length;
                return (
                  <section
                    key={group.specialty}
                    id={specialtySlug(group.specialty, "cas")}
                    /*
                     * Offset d'ancrage = en-tête du Shell (h-14 → 56 px) + en-tête de groupe
                     * collant (mesuré ≈41 px en mobile 390×844 → ≈97 px requis). `scroll-mt-32`
                     * (128 px) garantit que la 1re carte n'est jamais cachée par l'en-tête
                     * collant ; en desktop l'en-tête du Shell est masqué (2px de respiration sous
                     * le bord), 96 px suffisent d'où `md:scroll-mt-24`.
                     */
                    className="scroll-mt-32 md:scroll-mt-24"
                  >
                    <div className="sticky top-14 z-10 -mx-5 mb-3 flex items-center gap-2 border-b border-border bg-bg/85 px-5 py-2 backdrop-blur-xl md:-mx-10 md:top-2 md:px-10">
                      <span className="text-base" aria-hidden>
                        {specialtyEmoji(group.specialty)}
                      </span>
                      <h3 className="min-w-0 flex-1 truncate font-display text-sm font-medium tracking-tight text-fg">
                        {group.specialty}
                      </h3>
                      {completed > 0 ? (
                        <span className="shrink-0 text-[11px] font-medium text-primary">
                          {completed} terminé{completed > 1 ? "s" : ""}
                        </span>
                      ) : null}
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-subtle">
                        {group.items.length}
                      </span>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      {group.items.map((item) => (
                        <ContentCard
                          key={item.id}
                          item={item}
                          className="scroll-mt-32 md:scroll-mt-24"
                          showSpecialty={false}
                        />
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </section>
        <section className="mt-8">
          <ClinicalAIWidget />
        </section>

        <section className="mt-8 flex flex-col gap-3 rounded-[var(--radius-xl)] bg-card p-5 shadow-[var(--shadow-border)] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <Sparkles className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
            <div>
              <p className="font-medium">Débloquer tous les dossiers</p>
              <p className="mt-0.5 text-sm text-muted">
                Des cas offerts ; les cas avancés sont inclus dans chaque spécialité Premium.
              </p>
            </div>
          </div>
          <Link to="/pro" className={buttonVariants({ className: "shrink-0" })}>
            Découvrir Premium
            <ArrowRight className="size-4" />
          </Link>
        </section>
      </Page>
    </Shell>
  );
}

function FilterChip({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={buttonVariants({
        variant: active ? "default" : "secondary",
        size: "pill",
        /* `pill` vaut 40 px à la source : la cible tactile du filtre doit
           atteindre 44 px (WCAG 2.5.5 / audit mobile 390 px). */
        className: "h-11",
      })}
    >
      {label}
      {/* Compteur en pleine opacité : `opacity-70` sur le libellé actif
          (texte clair sur brun) tombait à ~3,8:1 en thème sombre — AA cassé
          pour un texte de 11 px. La hiérarchie vient de la taille et de la
          fonte mono, pas d'une transparence. */}
      <span className="font-mono text-[11px] tabular-nums">{count}</span>
    </button>
  );
}

function Summary({
  label,
  value,
  state,
  accent = false,
}: {
  label: string;
  value: number;
  state: "loading" | "ready" | "error";
  accent?: boolean;
}) {
  return (
    <div className="optimus-card min-w-0 px-3 py-3 text-center" aria-busy={state === "loading"}>
      {/*
       * A11Y-8 — la valeur chiffrée reçoit un nom accessible explicite via du
       * texte `sr-only` (« Dossiers : 12 ») ; le libellé visuel est masqué aux
       * lecteurs d'écran pour éviter de le lire deux fois. Pas d'`aria-label`
       * sur un <p> générique (non fiable, WCAG 4.1.2).
       *
       * Tant que le catalogue n'est pas chargé, aucune valeur n'est annoncée
       * (« 0 dossier » serait faux) : squelette pendant le fetch, tiret après
       * un échec.
       */}
      <p
        className={`font-display text-2xl font-medium tabular-nums ${
          accent ? "text-primary" : "text-fg"
        }`}
      >
        {state === "loading" ? (
          <span
            className="optimus-skeleton mx-auto block h-7 w-10 rounded-full"
            aria-hidden="true"
          />
        ) : (
          <>
            <span className="sr-only">{`${label} : `}</span>
            {state === "error" ? "—" : value}
          </>
        )}
      </p>
      <p
        aria-hidden
        className="mt-0.5 truncate text-[11px] font-medium uppercase tracking-wider text-muted"
      >
        {label}
      </p>
    </div>
  );
}

/**
 * Squelette de la liste des dossiers — même gabarit que les cartes réelles
 * (en-tête de spécialité collant + grille responsive), pour que l'arrivée du
 * catalogue (~864 Ko) ne provoque pas de saut de mise en page.
 */
function CaseListSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Chargement des dossiers cliniques…</span>
      <div aria-hidden="true" className="space-y-2">
        {[0, 1].map((group) => (
          <div key={group}>
            <div className="mb-3 flex items-center gap-2 border-b border-border py-2">
              <div className="optimus-skeleton size-5 rounded-full" />
              <div className="optimus-skeleton h-4 w-36 rounded-full" />
              <div className="optimus-skeleton ml-auto h-3 w-6 rounded-full" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {[0, 1, 2].map((card) => (
                <div key={card} className="optimus-card p-4">
                  <div className="flex items-start gap-3">
                    <div className="optimus-skeleton size-11 shrink-0 rounded-[var(--radius-md)]" />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="optimus-skeleton h-3 w-16 rounded-full" />
                      <div className="optimus-skeleton h-4 w-4/5 rounded-full" />
                      <div className="optimus-skeleton h-3 w-1/2 rounded-full" />
                    </div>
                  </div>
                  <div className="mt-3 space-y-2">
                    <div className="optimus-skeleton h-3 w-full rounded-full" />
                    <div className="optimus-skeleton h-3 w-2/3 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
