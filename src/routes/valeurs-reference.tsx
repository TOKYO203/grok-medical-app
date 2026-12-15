import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  Copy,
  FlaskConical,
  Info,
  Link2,
  RotateCcw,
  Search,
  ShieldAlert,
  Star,
  TestTube,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Page, PageHeader, Shell } from "@/components/shell";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  countCritical,
  filterValues,
  hasCritical,
  listCategories,
  loadAllValues,
  type ReferenceValue,
} from "@/content/valeurs-reference";

export const Route = createFileRoute("/valeurs-reference")({
  component: ValeursReferencePage,
});

const FAVORITES_KEY = "optimus.valeurs-reference.favorites";

type FilterMode = "all" | "favorites" | "critical";

/** Formatage déterministe (pas de dépendance à l’ICU serveur → pas d’hydratation divergente). */
function formatNumber(value: number): string {
  const [integer, decimals] = String(value).split(".");
  return decimals ? `${integer},${decimals}` : integer;
}

function formatRange(min: number | null, max: number | null, unit: string): string {
  const suffix = unit ? ` ${unit}` : "";
  if (min !== null && max !== null) return `${formatNumber(min)} – ${formatNumber(max)}${suffix}`;
  if (min !== null) return `≥ ${formatNumber(min)}${suffix}`;
  if (max !== null) return `≤ ${formatNumber(max)}${suffix}`;
  return unit;
}

/** Persiste les favoris localement, sans dépendance à un compte. */
/** Un seul avertissement par session : on n'inonde pas l'écran de toasts. */
let favouritesPersistWarned = false;

function useFavorites() {
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(FAVORITES_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        setFavoriteIds(parsed.filter((id): id is string => typeof id === "string"));
      }
    } catch {
      // Stockage indisponible (navigation privée stricte) : les favoris restent éphémères.
    }
  }, []);

  /** Écrit les favoris ; sur échec, l'état reste utilisable mais on le DIT. */
  function persistFavorites(next: string[]) {
    try {
      window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
    } catch (error) {
      console.error("[valeurs-reference] favoris non persistés", error);
      if (favouritesPersistWarned) return;
      favouritesPersistWarned = true;
      toast("Favoris conservés pour cette session seulement", {
        description:
          "Le stockage local du navigateur est indisponible : les étoiles fonctionnent, mais seront perdues au rechargement.",
        duration: 5000,
      });
    }
  }

  function toggleFavorite(id: string) {
    const next = favoriteIds.includes(id)
      ? favoriteIds.filter((favoriteId) => favoriteId !== id)
      : [...favoriteIds, id];
    setFavoriteIds(next);
    persistFavorites(next);
  }

  return { favoriteIds, toggleFavorite };
}

function buildValueText(value: ReferenceValue): string {
  const lines: string[] = [];
  lines.push(value.abbreviation ? `${value.name} (${value.abbreviation})` : value.name);

  if (value.indications?.length) {
    lines.push("", "Indications du dosage :", ...value.indications.map((item) => `• ${item}`));
  }

  if (value.ranges.length) {
    lines.push("", "Valeurs de référence :");
    for (const range of value.ranges) {
      const note = range.note ? ` — ${range.note}` : "";
      lines.push(`• ${range.label} : ${formatRange(range.min, range.max, range.unit)}${note}`);
    }
  }

  const low = value.critical?.low;
  const high = value.critical?.high;
  if (low != null || high != null) {
    lines.push("", "Seuils d’alerte :");
    const unit = value.critical?.unit ?? "";
    if (low != null) lines.push(`• Bas : ${formatRange(null, low, unit)}`);
    if (high != null) lines.push(`• Haut : ${formatRange(high, null, unit)}`);
    if (value.critical?.note) lines.push(`  ${value.critical.note}`);
  }

  if (value.interpretationLow) lines.push("", `Bas : ${value.interpretationLow}`);
  if (value.interpretationHigh) lines.push(`Haut : ${value.interpretationHigh}`);

  if (value.sources.length) {
    lines.push("", `Sources : ${value.sources.map((source) => source.label).join(" ; ")}`);
  }

  return lines.join("\n");
}

function ValeursReferencePage() {
  const categories = useMemo(() => listCategories(), []);
  const allValues = useMemo(() => loadAllValues(), []);
  const valuesById = useMemo(
    () => new Map(allValues.map((value) => [value.id, value])),
    [allValues],
  );
  const criticalCount = useMemo(() => countCritical(allValues), [allValues]);
  const { favoriteIds, toggleFavorite } = useFavorites();
  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [mode, setMode] = useState<FilterMode>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);

  const filtered = useMemo(() => {
    let values = filterValues(allValues, query);
    if (activeCategory) values = values.filter((value) => value.category === activeCategory);
    if (mode === "favorites") values = values.filter((value) => favoriteSet.has(value.id));
    if (mode === "critical") values = values.filter(hasCritical);
    return [...values].sort((a, b) => a.name.localeCompare(b.name, "fr"));
  }, [allValues, query, activeCategory, mode, favoriteSet]);

  const filtersActive = query.trim() !== "" || activeCategory !== null || mode !== "all";

  function resetFilters() {
    setQuery("");
    setActiveCategory(null);
    setMode("all");
  }

  function jumpTo(id: string) {
    setQuery("");
    setActiveCategory(null);
    setMode("all");
    setExpandedId(id);
    window.setTimeout(() => {
      document
        .getElementById(`valeur-${id}`)
        ?.scrollIntoView({
          behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
            ? "auto"
            : "smooth",
          block: "center",
        });
    }, 120);
  }

  return (
    <Shell title="Valeurs de référence">
      <Page>
        <PageHeader
          kicker="Outils cliniques"
          title="Valeurs de référence"
          description="Intervalles usuels, indications du dosage, conditions de prélèvement et seuils d’alerte. Les valeurs varient selon la méthode et le laboratoire : vérifier toujours le référentiel local."
        />

        <dl className="mt-6 grid grid-cols-3 gap-3" data-reference-stats>
          <StatCard icon={FlaskConical} value={allValues.length} label="fiches" />
          <StatCard icon={ClipboardCheck} value={categories.length} label="catégories" />
          <StatCard icon={AlertTriangle} value={criticalCount} label="alertes" accent />
        </dl>

        <div className="mt-4 overflow-hidden rounded-[var(--radius-lg)] bg-card shadow-[var(--shadow-border)]">
          <button
            type="button"
            onClick={() => setGuideOpen((open) => !open)}
            aria-expanded={guideOpen}
            aria-controls={guideOpen ? "guide-prelevement" : undefined}
            className="flex w-full items-center gap-3 p-4 text-left transition-colors hover:bg-secondary/60"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
              <Info className="size-4" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">
                Bien prélever : jeûne, garrot, hémolyse
              </span>
              <span className="mt-0.5 block text-xs text-muted">
                Les erreurs pré-analytiques expliquent une grande partie des résultats aberrants.
              </span>
            </span>
            <ChevronDown
              className={cn(
                "size-4 shrink-0 text-muted transition-transform",
                guideOpen && "rotate-180",
              )}
              aria-hidden
            />
          </button>
          {guideOpen ? (
            <div id="guide-prelevement" className="border-t border-border p-4">
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {PREANALYTIC_RULES.map((rule) => (
                  <li key={rule.title} className="rounded-[var(--radius-md)] bg-secondary/60 p-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-primary">
                      {rule.title}
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-muted">{rule.text}</p>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs leading-relaxed text-subtle">
                Conversions utiles : 1 g/L = 100 mg/dL · 1 mmol/L de glucose = 18 mg/dL · 1 kPa ≈
                7,5 mmHg. En cas de doute sur un prélèvement, appeler le laboratoire avant de
                conclure.
              </p>
            </div>
          ) : null}
        </div>

        <div className="mt-5 space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <Input
              type="search"
              aria-label="Rechercher un paramètre biologique"
              placeholder="Rechercher : Hb, kaliémie, prélèvement à jeun…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="pl-9"
            />
          </div>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrer les fiches">
            <ModeChip active={mode === "all"} onClick={() => setMode("all")}>
              Toutes
            </ModeChip>
            <ModeChip
              active={mode === "favorites"}
              onClick={() => setMode("favorites")}
              icon={Star}
            >
              Favoris ({favoriteIds.length})
            </ModeChip>
            <ModeChip
              active={mode === "critical"}
              onClick={() => setMode("critical")}
              icon={AlertTriangle}
            >
              Seuils d’alerte ({criticalCount})
            </ModeChip>
          </div>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Choisir une catégorie">
            <CategoryChip
              active={activeCategory === null}
              onClick={() => setActiveCategory(null)}
              label={`Tous (${allValues.length})`}
            />
            {categories.map((category) => (
              <CategoryChip
                key={category.id}
                active={activeCategory === category.id}
                onClick={() =>
                  setActiveCategory(category.id === activeCategory ? null : category.id)
                }
                label={`${category.label} (${category.count})`}
              />
            ))}
          </div>
        </div>

        <div className="mt-5 flex min-h-5 items-center justify-between gap-3">
          <p className="text-xs text-muted" aria-live="polite" data-reference-count>
            {filtered.length} paramètre{filtered.length > 1 ? "s" : ""}
            {query.trim() ? ` pour « ${query.trim()} »` : ""}
            {activeCategory
              ? ` · ${categories.find((category) => category.id === activeCategory)?.label ?? ""}`
              : ""}
            {mode === "favorites" ? " · favoris" : ""}
            {mode === "critical" ? " · seuils d’alerte" : ""}
          </p>
          {filtersActive ? (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-muted transition-colors hover:bg-secondary hover:text-fg"
            >
              <RotateCcw className="size-3.5" aria-hidden />
              Réinitialiser
            </button>
          ) : null}
        </div>

        {filtered.length === 0 ? (
          <EmptyState mode={mode} query={query} onReset={resetFilters} />
        ) : (
          <ul className="mt-2 space-y-2">
            {filtered.map((value) => (
              <ValueCard
                key={value.id}
                value={value}
                valuesById={valuesById}
                expanded={expandedId === value.id}
                favorite={favoriteSet.has(value.id)}
                onToggle={() => setExpandedId(expandedId === value.id ? null : value.id)}
                onToggleFavorite={() => toggleFavorite(value.id)}
                onJump={jumpTo}
              />
            ))}
          </ul>
        )}

        <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
          <Link to="/calculateurs" className="font-medium text-primary hover:underline">
            Calculateurs cliniques
          </Link>
          <span aria-hidden>·</span>
          <Link to="/sources" className="font-medium text-primary hover:underline">
            Sources et référentiels
          </Link>
        </div>
      </Page>
    </Shell>
  );
}

const PREANALYTIC_RULES = [
  {
    title: "Jeûne",
    text: "8 à 12 h pour la glycémie à jeun et le bilan lipidique ; l’eau reste autorisée.",
  },
  {
    title: "Garrot",
    text: "Moins d’une minute : au-delà, potassium et protéines augmentent artificiellement.",
  },
  {
    title: "Hémolyse",
    text: "Première cause de fausse hyperkaliémie. Ne pas secouer le tube, respecter le remplissage.",
  },
  {
    title: "Délai",
    text: "Gaz du sang < 30 min sur glace ; NFS < 4 h ; protéger la bilirubine de la lumière.",
  },
  {
    title: "Tube",
    text: "EDTA (NFS), citraté (hémostase), hépariné (gaz du sang), sec (biochimie).",
  },
  {
    title: "Heure",
    text: "Certains dosages sont rythmés : noter l’heure et la prise de médicaments sur la demande.",
  },
];

function StatCard({
  icon: Icon,
  value,
  label,
  accent = false,
}: {
  icon: LucideIcon;
  value: number;
  label: string;
  accent?: boolean;
}) {
  return (
    <div className="rounded-[var(--radius-lg)] bg-card p-3 shadow-[var(--shadow-border)]">
      <dt className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-[0.12em] text-muted">
        <Icon className={cn("size-3.5", accent ? "text-danger" : "text-primary")} aria-hidden />
        <span className="min-w-0 leading-tight">{label}</span>{" "}
      </dt>
      <dd className="mt-1 font-display text-2xl font-medium tabular-nums">{value}</dd>
    </div>
  );
}

function ModeChip({
  active,
  onClick,
  icon: Icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon?: LucideIcon;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
        active
          ? "bg-primary text-primary-fg"
          : "bg-secondary text-muted hover:bg-card hover:text-fg",
      )}
    >
      {Icon ? <Icon className="size-3.5" aria-hidden /> : null}
      {children}
    </button>
  );
}

function CategoryChip({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
        active
          ? "bg-primary text-primary-fg shadow-[var(--shadow-soft)]"
          : "bg-card text-muted shadow-[var(--shadow-border)] hover:text-fg",
      )}
    >
      {label}
    </button>
  );
}

function EmptyState({
  mode,
  query,
  onReset,
}: {
  mode: FilterMode;
  query: string;
  onReset: () => void;
}) {
  const isFavorites = mode === "favorites";
  const isCritical = mode === "critical";
  return (
    <div className="mt-4 rounded-[var(--radius-lg)] border border-dashed border-border p-8 text-center">
      <p className="font-display text-lg font-medium">
        {isFavorites
          ? "Aucun favori pour l’instant"
          : isCritical
            ? "Aucune fiche ne correspond"
            : "Aucun paramètre trouvé"}
      </p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
        {isFavorites
          ? "Touchez l’étoile d’une fiche pour la retrouver ici à votre prochaine visite."
          : query.trim()
            ? `Essayez un autre terme ou une abréviation (Hb, K+, CRP…) plutôt que « ${query.trim()} ».`
            : "Modifiez le filtre de catégorie ou réinitialisez la recherche."}
      </p>
      <button
        type="button"
        onClick={onReset}
        className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-fg"
      >
        <RotateCcw className="size-4" aria-hidden />
        Voir tous les paramètres
      </button>
    </div>
  );
}

function ValueCard({
  value,
  valuesById,
  expanded,
  favorite,
  onToggle,
  onToggleFavorite,
  onJump,
}: {
  value: ReferenceValue;
  valuesById: Map<string, ReferenceValue>;
  expanded: boolean;
  favorite: boolean;
  onToggle: () => void;
  onToggleFavorite: () => void;
  onJump: (id: string) => void;
}) {
  const panelId = `valeur-panel-${value.id}`;
  const firstRange = value.ranges[0];
  const extraRanges = Math.max(0, value.ranges.length - 1);
  const critical = hasCritical(value);
  const relatedValues = (value.related ?? [])
    .map((id) => valuesById.get(id))
    .filter((item): item is ReferenceValue => Boolean(item));

  return (
    <li
      id={`valeur-${value.id}`}
      data-value-id={value.id}
      data-critical={critical ? "true" : undefined}
      className="scroll-mt-24 overflow-hidden rounded-[var(--radius-xl)] bg-card shadow-[var(--shadow-border)]"
    >
      <div className="flex items-stretch">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-controls={expanded ? panelId : undefined}
          className="flex min-w-0 flex-1 items-center gap-3 p-4 pr-2 text-left transition-colors hover:bg-secondary/60"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
            <FlaskConical className="size-5" strokeWidth={1.7} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-medium">{value.name}</span>
              {value.abbreviation ? (
                <span className="text-xs text-muted">({value.abbreviation})</span>
              ) : null}
            </span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              {value.subcategory ? <span>{value.subcategory}</span> : null}
              {firstRange ? (
                <span className="font-medium tabular-nums text-primary">
                  {formatRange(firstRange.min, firstRange.max, firstRange.unit)}
                </span>
              ) : null}
              {extraRanges > 0 ? (
                <span>
                  +{extraRanges} profil{extraRanges > 1 ? "s" : ""}
                </span>
              ) : null}
              {critical ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-danger/10 px-2 py-0.5 text-xs font-semibold uppercase tracking-[0.08em] text-danger">
                  <AlertTriangle className="size-3" aria-hidden />
                  Seuil d’alerte
                </span>
              ) : null}
            </span>
          </span>
          <ChevronDown
            className={cn(
              "size-4 shrink-0 text-muted transition-transform",
              expanded && "rotate-180",
            )}
            aria-hidden
          />
        </button>

        <button
          type="button"
          onClick={onToggleFavorite}
          aria-pressed={favorite}
          aria-label={
            favorite ? `Retirer ${value.name} des favoris` : `Ajouter ${value.name} aux favoris`
          }
          className="flex w-11 shrink-0 items-center justify-center border-l border-border/60 text-muted transition-colors hover:bg-secondary/60 hover:text-primary"
        >
          <Star className={cn("size-4", favorite && "fill-current text-primary")} aria-hidden />
        </button>
      </div>

      {expanded ? (
        <div id={panelId} className="space-y-5 border-t border-border p-4">
          {value.indications?.length ? (
            <DetailSection title="Indications du dosage" icon={ClipboardList}>
              <ul className="grid gap-1.5 text-sm sm:grid-cols-2">
                {value.indications.map((indication) => (
                  <li key={indication} className="flex gap-2">
                    <span
                      className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary"
                      aria-hidden
                    />
                    <span className="leading-relaxed">{indication}</span>
                  </li>
                ))}
              </ul>
            </DetailSection>
          ) : null}

          {value.sample ? (
            <DetailSection title="Prélèvement et précautions" icon={TestTube}>
              <dl className="grid gap-2 text-sm sm:grid-cols-3">
                {value.sample.fasting ? (
                  <div>
                    <dt className="text-xs text-muted">Jeûne</dt>
                    <dd className="font-medium">{value.sample.fasting}</dd>
                  </div>
                ) : null}
                {value.sample.tube ? (
                  <div>
                    <dt className="text-xs text-muted">Tube / anticoagulant</dt>
                    <dd className="font-medium">{value.sample.tube}</dd>
                  </div>
                ) : null}
                {value.sample.timing ? (
                  <div>
                    <dt className="text-xs text-muted">Moment</dt>
                    <dd className="font-medium">{value.sample.timing}</dd>
                  </div>
                ) : null}
              </dl>
              {value.sample.precautions?.length ? (
                <div className="mt-3 rounded-[var(--radius-md)] bg-warn/10 p-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.12em] text-warn">
                    Pièges à connaître
                  </p>
                  <ul className="mt-1.5 space-y-1 text-sm">
                    {value.sample.precautions.map((precaution) => (
                      <li key={precaution} className="flex gap-2">
                        <span
                          className="mt-1.5 size-1.5 shrink-0 rounded-full bg-warn"
                          aria-hidden
                        />
                        <span className="leading-relaxed">{precaution}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </DetailSection>
          ) : null}

          <DetailSection title="Valeurs de référence" icon={FlaskConical}>
            <ul className="divide-y divide-border overflow-hidden rounded-[var(--radius-md)] bg-secondary/50">
              {value.ranges.map((range, index) => (
                <li
                  key={`${range.label}-${index}`}
                  className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3 py-2 text-sm"
                >
                  <span className="font-medium">{range.label}</span>
                  <span className="font-medium tabular-nums text-primary">
                    {formatRange(range.min, range.max, range.unit)}
                  </span>
                  {range.note ? (
                    <span className="w-full text-xs text-muted">{range.note}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </DetailSection>

          {critical ? (
            <DetailSection title="Seuils d’alerte" icon={ShieldAlert}>
              <div className="grid gap-2 sm:grid-cols-2">
                {value.critical?.low != null ? (
                  <div className="rounded-[var(--radius-md)] bg-info/10 p-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-info">
                      Bas
                    </p>
                    <p className="mt-0.5 font-display text-xl font-medium text-info">
                      {formatRange(null, value.critical.low, value.critical.unit ?? "")}
                    </p>
                  </div>
                ) : null}
                {value.critical?.high != null ? (
                  <div className="rounded-[var(--radius-md)] bg-danger/10 p-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-danger">
                      Haut
                    </p>
                    <p className="mt-0.5 font-display text-xl font-medium text-danger">
                      {formatRange(value.critical.high, null, value.critical.unit ?? "")}
                    </p>
                  </div>
                ) : null}
              </div>
              {value.critical?.note ? (
                <p className="mt-2 text-xs leading-relaxed text-muted">{value.critical.note}</p>
              ) : null}
            </DetailSection>
          ) : null}

          {value.interpretationLow || value.interpretationHigh ? (
            <DetailSection
              title="Interprétation"
              icon={value.interpretationHigh ? TrendingUp : TrendingDown}
            >
              <div className="space-y-2 text-sm">
                {value.interpretationLow ? (
                  <div className="rounded-[var(--radius-md)] bg-info/10 p-2.5">
                    <span className="font-medium text-info">↓ Bas : </span>
                    <span className="text-foreground">{value.interpretationLow}</span>
                  </div>
                ) : null}
                {value.interpretationHigh ? (
                  <div className="rounded-[var(--radius-md)] bg-warn/10 p-2.5">
                    <span className="font-medium text-warn">↑ Haut : </span>
                    <span className="text-foreground">{value.interpretationHigh}</span>
                  </div>
                ) : null}
              </div>
            </DetailSection>
          ) : null}

          {value.conversions?.length ? (
            <DetailSection title="Conversions d’unités" icon={ArrowLeftRight}>
              <ul className="space-y-1 text-sm">
                {value.conversions.map((conversion) => (
                  <li
                    key={`${conversion.from}-${conversion.to}`}
                    className="flex flex-wrap items-baseline justify-between gap-2 rounded-[var(--radius-md)] bg-secondary/50 px-3 py-1.5"
                  >
                    <span className="font-medium tabular-nums">
                      1 {conversion.from} = {formatNumber(conversion.factor)} {conversion.to}
                    </span>
                    {conversion.note ? (
                      <span className="text-xs text-muted">{conversion.note}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </DetailSection>
          ) : null}

          {relatedValues.length ? (
            <DetailSection title="À consulter avec" icon={Link2}>
              <div className="flex flex-wrap gap-2">
                {relatedValues.map((related) => (
                  <button
                    key={related.id}
                    type="button"
                    onClick={() => onJump(related.id)}
                    className="rounded-full bg-secondary px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:bg-primary-soft hover:text-primary"
                  >
                    {related.name}
                  </button>
                ))}
              </div>
            </DetailSection>
          ) : null}

          <DetailSection title="Sources" icon={BookOpen}>
            <ul className="space-y-1 text-xs text-muted">
              {value.sources.map((source) => (
                <li key={source.label}>
                  ·{" "}
                  {source.url ? (
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noreferrer"
                      className="underline-offset-2 hover:text-fg hover:underline"
                    >
                      {source.label}
                    </a>
                  ) : (
                    source.label
                  )}
                </li>
              ))}
            </ul>
          </DetailSection>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
            <p className="text-xs text-subtle">
              Valeurs indicatives — à confronter au référentiel du laboratoire.
            </p>
            <button
              type="button"
              onClick={() => void copyValueToClipboard(value)}
              className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:text-fg"
            >
              <Copy className="size-3.5" aria-hidden />
              Copier la fiche
            </button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

function DetailSection({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: LucideIcon;
  children: ReactNode;
}) {
  return (
    <section>
      <h4 className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-[0.14em] text-muted">
        <Icon className="size-3.5" aria-hidden />
        {title}
      </h4>
      <div className="mt-2">{children}</div>
    </section>
  );
}

async function copyValueToClipboard(value: ReferenceValue) {
  try {
    await navigator.clipboard.writeText(buildValueText(value));
    toast.success("Fiche copiée dans le presse-papiers");
  } catch {
    toast.error("Copie impossible sur cet appareil");
  }
}
