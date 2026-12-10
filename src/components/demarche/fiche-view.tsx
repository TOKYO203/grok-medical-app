import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  AlertOctagon,
  BookMarked,
  ChevronDown,
  Info,
  Lightbulb,
  Link2,
  MapPin,
  Pill,
  ShieldAlert,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { CalloutTone, FicheBlock, FicheContent, FicheSection } from "@/core/demarche";
import { demarchePart, resolveSectionPart } from "@/core/demarche-plan";
import { useI18n, type Locale } from "@/i18n";
import { formatFullDate } from "@/i18n/format";
import { cn } from "@/lib/utils";
import { buildFicheOutline, type FicheOutlineEntry } from "./fiche-outline";
import { readingLabel, revisionText } from "./fiche-read-labels";
import { FICHE_READING_CSS } from "./fiche-reading-css";
import { FicheMobileToc } from "./fiche-mobile-toc";
import { FicheReadingProgress } from "./fiche-reading-progress";
import { FicheToc } from "./fiche-toc";
import { SectionPlanEyebrow } from "./plan-nav";
import { viewPanelId } from "./view-tabs";

/**
 * Encadrés : chaque ton consomme les variables sémantiques du design system
 * (`--tone-*-soft` / `--tone-*-border`) au lieu de composer une teinte ad hoc.
 * Conséquence : les cinq encadrés suivent le thème clair/sombre et restent
 * cohérents avec `Badge`, `Card` et les surfaces du produit.
 */
const TONE_META: Record<
  CalloutTone,
  { labelKey: string; icon: LucideIcon; frame: string; iconClass: string }
> = {
  urgence: {
    labelKey: "demarche.tone.urgence",
    icon: AlertOctagon,
    frame: "bg-[var(--tone-danger-soft)] ring-1 ring-[var(--tone-danger-border)]",
    iconClass: "text-[color:var(--tone-danger)]",
  },
  prudence: {
    labelKey: "demarche.tone.prudence",
    icon: ShieldAlert,
    frame: "bg-[var(--tone-warn-soft)] ring-1 ring-[var(--tone-warn-border)]",
    iconClass: "text-[color:var(--tone-warn)]",
  },
  reflexe: {
    labelKey: "demarche.tone.reflexe",
    icon: Zap,
    frame: "bg-[var(--tone-accent-soft)] ring-1 ring-[var(--tone-accent-border)]",
    iconClass: "text-[color:var(--tone-accent)]",
  },
  retenir: {
    labelKey: "demarche.tone.retenir",
    icon: BookMarked,
    frame: "bg-[var(--tone-info-soft)] ring-1 ring-[var(--tone-info-border)]",
    iconClass: "text-[color:var(--tone-info)]",
  },
  memo: {
    labelKey: "demarche.tone.memo",
    icon: Lightbulb,
    frame: "bg-[var(--tone-neutral-soft)] ring-1 ring-[var(--tone-neutral-border)]",
    iconClass: "text-muted",
  },
};

/**
 * Mode de rendu partagé par toute la fiche.
 *
 * `reading` était auparavant passé de composant en composant (`Block`,
 * `ReadingSection`, `FicheMetadata`) : quatre signatures portaient le même
 * booléen. Un contexte de portée locale le remplace — le mode n'est plus un
 * paramètre d'API publique, c'est le mode de la vue.
 */
const FicheReadingContext = createContext<boolean>(false);

function useReadingMode(): boolean {
  return useContext(FicheReadingContext);
}

function Block({ block }: { block: FicheBlock }) {
  const { t } = useI18n();
  const reading = useReadingMode();

  if (block.type === "paragraph") {
    return (
      <p
        className={cn(
          "text-muted",
          reading ? "text-base leading-[1.7]" : "text-[13px] leading-relaxed sm:text-sm",
        )}
      >
        {block.text}
      </p>
    );
  }

  if (block.type === "list") {
    return (
      <ul className="space-y-1.5">
        {block.items.map((item, index) => (
          <li
            key={index}
            className={cn(
              "flex gap-2",
              reading ? "text-base leading-[1.7]" : "text-[13px] leading-relaxed sm:text-sm",
            )}
          >
            <span
              aria-hidden
              className={cn("shrink-0 rounded-full bg-accent", reading ? "mt-[0.6em] size-1.5" : "mt-1.5 size-1.5")}
            />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    );
  }

  if (block.type === "table") {
    const columns = block.columns;
    return (
      <div
        className={cn(
          "min-w-0",
          reading
            ? "overflow-hidden rounded-[var(--radius-md)] ring-1 ring-border sm:overflow-x-auto"
            : "-mx-1 overflow-x-auto",
        )}
        data-fiche-table-stack={reading ? "" : undefined}
      >
        <table
          className={cn(
            "w-full border-collapse text-left",
            reading ? "min-w-[32rem] text-base leading-[1.6]" : "min-w-[30rem] text-[12px] sm:text-[13px]",
          )}
        >
          <thead>
            <tr>
              {columns.map((column) => (
                <th
                  key={column}
                  scope="col"
                  className={cn(
                    "align-bottom font-semibold uppercase tracking-wider text-subtle",
                    reading
                      ? "border-b-2 border-border px-3 py-2 text-[12px]"
                      : "border-b border-border pb-2 pr-3",
                  )}
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {/* La cellule 0 est un LIBELLÉ dans tout le corpus (« Terrain »,
                « Examen », « 1re intention »…) : elle porte donc un
                `<th scope="row">`, en-tête de ligne pour les lecteurs d'écran et
                ancre de la colonne teintée de la variante « lecture ». */}
            {block.rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="align-top">
                {row.map((cell, cellIndex) => {
                  const rowHeader = cellIndex === 0;
                  const cellClass = cn(
                    "text-left",
                    reading
                      ? "px-3 py-1.5 text-sm leading-[1.55] break-words"
                      : "border-b border-border/60 py-2 pr-3 leading-relaxed",
                    reading && rowIndex > 0 ? "border-t border-border/60" : undefined,
                    rowHeader
                      ? reading
                        ? "sm:w-[11rem] align-top border-r border-border/70 bg-secondary/60 font-semibold text-fg"
                        : "font-medium text-fg"
                      : "text-muted",
                  );

                  if (rowHeader) {
                    return (
                      <th key={cellIndex} scope="row" data-label={columns[cellIndex]} className={cellClass}>
                        {cell}
                      </th>
                    );
                  }

                  return (
                    <td key={cellIndex} data-label={columns[cellIndex]} className={cellClass}>
                      {cell}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (block.type === "image") {
    return (
      <figure className="overflow-hidden rounded-[var(--radius-md)] bg-secondary ring-1 ring-border">
        <img
          src={block.src}
          alt={block.alt}
          loading="lazy"
          decoding="async"
          className="block h-auto max-h-[26rem] w-full object-contain"
        />
        {block.caption || block.credit ? (
          <figcaption className="space-y-0.5 px-3 py-2 text-[11px] leading-snug text-subtle">
            {block.caption ? <span className="block text-muted">{block.caption}</span> : null}
            {block.credit ? (
              <span className="block">
                {block.sourceUrl ? (
                  <a
                    href={block.sourceUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-primary underline-offset-4 hover:underline"
                  >
                    {block.credit}
                  </a>
                ) : (
                  block.credit
                )}
                {block.license ? ` · ${block.license}` : ""}
              </span>
            ) : null}
          </figcaption>
        ) : null}
      </figure>
    );
  }

  const meta = TONE_META[block.tone];
  const Icon = meta.icon;
  return (
    <div
      data-demarche-callout={block.tone}
      className={cn("rounded-[var(--radius-lg)]", reading ? "p-4" : "p-3.5", meta.frame)}
    >
      <div className="flex items-center gap-2">
        <Icon className={cn("size-4 shrink-0", meta.iconClass)} aria-hidden />
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">
          {t(meta.labelKey)}
        </p>
      </div>
      <p
        className={cn(
          "mt-1.5 font-medium text-fg",
          reading ? "text-base font-semibold leading-snug" : "text-[13px] leading-snug",
        )}
      >
        {block.title}
      </p>
      <p
        className={cn(
          "mt-1 text-muted",
          reading ? "text-base leading-[1.7]" : "text-[12px] leading-relaxed sm:text-[13px]",
        )}
      >
        {block.text}
      </p>
    </div>
  );
}

/**
 * Source d'une section, en pied de section. La fiche de nosographie du standard
 * porte ses sources à la RACINE (`content.sources`) ; ce pied reste rendu quand
 * une démarche en déclare.
 */
function SectionSources({ section }: { section: FicheSection }) {
  const { t } = useI18n();
  if (!section.sources?.length) return null;

  return (
    <div
      className="border-t border-border/60 pt-2.5"
      data-demarche-section-sources={section.id}
    >
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-subtle">
        {t("demarche.fiche.sectionSources")}
      </p>
      <ul className="mt-1 space-y-0.5">
        {section.sources.map((source) => (
          <li key={source.id} className="text-[11px] leading-snug text-muted">
            {source.url ? (
              <a
                href={source.url}
                target="_blank"
                rel="noreferrer noopener"
                className="text-primary underline-offset-4 hover:underline"
              >
                {source.organization ? `${source.organization} — ` : ""}
                {source.title}
                {source.year ? ` (${source.year})` : ""}
              </a>
            ) : (
              <>
                {source.organization ? `${source.organization} — ` : ""}
                {source.title}
                {source.year ? ` (${source.year})` : ""}
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Section de la PAGE DE LECTURE (≥ 768 px : flux continu).
 *
 * Sous 768 px la même section devient un accordéon : le bouton de pliage est
 * masqué en `md:` et le panneau forcé visible (`md:block`), donc une seule
 * structure DOM — pas de contenu dupliqué pour l'impression ni pour les ancres.
 * `@media print` force aussi le panneau ouvert (cf. `fiche-reading-css.ts`).
 *
 * L'état replié/déplié est désormais PORTÉ PAR LA VUE (`open`, `onToggle`) et
 * non plus par chaque section : un seul écouteur `hashchange` saisit les liens
 * profonds, le sommaire peut déplier sa cible, et N sections ne créent plus N
 * écouteurs concurrents.
 */
function ReadingSection({
  section,
  entry,
  showPlan,
  open,
  onToggle,
}: {
  section: FicheSection;
  entry: FicheOutlineEntry;
  showPlan: boolean;
  open: boolean;
  onToggle: (id: string) => void;
}) {
  const { locale } = useI18n();
  const headingId = `${entry.anchor}-heading`;
  const panelId = `${entry.anchor}-panel`;
  // Une fiche au plan explicite porte ses propres numéros (I à V) ; une fiche
  // historique garde la numérotation générée depuis l'index.
  const part = resolveSectionPart(section);
  const partDef = part ? demarchePart(part) : null;
  const numeral = section.part && partDef ? partDef.numeral : entry.number;

  return (
    <section
      id={entry.anchor}
      data-demarche-section={section.id}
      data-demarche-part={part ?? undefined}
      data-fiche-section-open={open ? "true" : "false"}
      aria-labelledby={headingId}
      className="scroll-mt-24 border-t border-border pt-6 first:border-t-0 first:pt-0"
    >
      {showPlan && section.part && part ? (
        <SectionPlanEyebrow partId={part} />
      ) : null}
      <div className="mt-2 flex items-start justify-between gap-3">
        <h2
          id={headingId}
          className="flex min-w-0 flex-wrap items-baseline gap-x-2 font-display text-2xl font-medium leading-snug text-fg md:text-2xl"
        >
          {numeral ? (
            <span aria-hidden className="font-mono text-sm tracking-[0.08em] text-accent">
              {numeral}.
            </span>
          ) : null}
          <span className="min-w-0">{entry.title}</span>
        </h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => onToggle(section.id)}
          className={cn(
            "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-muted transition-colors md:hidden",
            "hover:bg-secondary hover:text-fg",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-card",
          )}
        >
          <ChevronDown
            className={cn("size-4 transition-transform", open ? "rotate-180" : undefined)}
            aria-hidden
          />
          <span className="sr-only">
            {readingLabel(locale, open ? "collapseSection" : "expandSection")}
          </span>
        </button>
      </div>

      {section.summary ? (
        <p className="mt-1 max-w-[68ch] text-base leading-snug text-pretty text-subtle">
          {section.summary}
        </p>
      ) : null}

      <div
        id={panelId}
        data-fiche-section-panel
        className={cn("mt-3 space-y-4", !open && "hidden md:block")}
      >
        {section.blocks.map((block, blockIndex) => (
          <Block key={blockIndex} block={block} />
        ))}
        {section.sources?.length ? <SectionSources section={section} /> : null}
      </div>
    </section>
  );
}

/** Date ISO (`YYYY-MM-DD`) → horodatage du JOUR CIVIL local (pas de décalage UTC). */
function parseIsoDay(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!match) return null;
  const timestamp = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  ).getTime();
  return Number.isNaN(timestamp) ? null : timestamp;
}

/** « Révision : 1 déc. 2026 » — `null` quand la date est absente ou illisible. */
function revisionLabel(updatedAt: string, locale: Locale): string | null {
  if (!updatedAt) return null;
  const timestamp = parseIsoDay(updatedAt);
  return timestamp === null ? updatedAt : formatFullDate(timestamp, locale);
}

/**
 * Champs du standard éditorial longtemps IGNORÉS par l'écran : `disclaimer`,
 * `dosagePolicy`, `localAdaptations[]`, `updatedAt`. Rien n'est inventé : un
 * champ absent ne rend aucun bloc, et aucun libellé générique ne le remplace.
 */
function FicheMetadata({ content }: { content: FicheContent }) {
  const { locale } = useI18n();
  const adaptations = content.localAdaptations ?? [];
  const revision = revisionLabel(content.updatedAt, locale);
  const disclaimer = content.disclaimer;
  const dosagePolicy = content.dosagePolicy;

  if (!disclaimer && !dosagePolicy && adaptations.length === 0 && revision === null) return null;

  return (
    <section
      data-fiche-metadata
      aria-label={readingLabel(locale, "metadataAria")}
      className="mt-6 space-y-3 border-t border-border pt-5"
    >
      {adaptations.length > 0 ? (
        <section data-demarche-local-adaptations>
          <h2 className="flex items-center gap-2 font-display text-lg font-medium text-fg">
            <MapPin className="size-4 shrink-0 text-accent" aria-hidden />
            {readingLabel(locale, "localAdaptations")}
          </h2>
          <ul className="mt-2 space-y-2">
            {adaptations.map((adaptation, index) => (
              <li
                key={`${adaptation.country}-${index}`}
                data-demarche-local-adaptation={adaptation.country}
                className="rounded-[var(--radius-md)] bg-card p-3.5 shadow-[var(--shadow-border)]"
              >
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">
                  {adaptation.country}
                </p>
                {adaptation.programme ? (
                  <p className="mt-0.5 text-sm font-medium text-fg">{adaptation.programme}</p>
                ) : null}
                {adaptation.note ? (
                  <p className="mt-1 text-base leading-[1.7] text-muted">{adaptation.note}</p>
                ) : null}
                {adaptation.sourceId ? (
                  <p className="mt-1.5 font-mono text-[11px] leading-snug text-subtle">
                    {readingLabel(locale, "adaptationSource")} · {adaptation.sourceId}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {dosagePolicy ? (
        <div
          data-demarche-dosage-policy
          className="rounded-[var(--radius-md)] bg-secondary/70 px-3.5 py-2.5 ring-1 ring-border"
        >
          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-subtle">
            <Pill className="size-3.5 shrink-0" aria-hidden />
            {readingLabel(locale, "dosagePolicy")}
          </p>
          <p className="mt-1 text-[13px] leading-relaxed text-muted">{dosagePolicy}</p>
        </div>
      ) : null}

      {disclaimer ? (
        <div data-demarche-disclaimer className="flex gap-2">
          <Info className="mt-0.5 size-3.5 shrink-0 text-subtle" aria-hidden />
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-subtle">
              {readingLabel(locale, "disclaimer")}
            </p>
            <p className="mt-0.5 text-[12px] leading-relaxed text-muted">{disclaimer}</p>
          </div>
        </div>
      ) : null}

      {revision !== null ? (
        <p data-demarche-revision className="font-mono text-[11px] tabular-nums text-subtle">
          {revisionText(locale, revision)}
        </p>
      ) : null}
    </section>
  );
}

export type FicheViewVariant = "compact" | "reading";

/**
 * Vue « Fiche » — partagée par la démarche enrichie (`compact`) et la fiche de
 * nosographie (`reading`, page de lecture de référence).
 *
 * `reading` ajoute, sans changer le contenu éditorial :
 *   • un sommaire sticky ≥ 1280 px avec `aria-current` au défilement ;
 *   • un sommaire intégré repliable sous 1280 px (accordéons de section) ;
 *   • une barre de progression de lecture (filet 3 px + `progressbar` a11y) ;
 *   • le flux continu ≥ 768 px (accordéons sous ce seuil) ;
 *   • la numérotation romaine générée depuis l'index ;
 *   • les tableaux empilés en cartes libellé/valeur < 640 px ;
 *   • les champs `disclaimer` / `dosagePolicy` / `localAdaptations` / `updatedAt`.
 *
 * `compact` conserve le rendu historique de `/demarche/$id`.
 */
export function FicheView({
  content,
  variant = "compact",
  showToc = true,
  showPlan = false,
}: {
  content: FicheContent;
  variant?: FicheViewVariant;
  /** Affiche le chapeau « Étape n sur 7 » propre au plan d'orientation. */
  showPlan?: boolean;
  /**
   * `false` quand la page hôte porte elle-même le rail (cas de
   * `/demarche/$id`, qui affiche le plan en sept temps). Le composant reste
   * alors une simple colonne de lecture, sans sommaire interne.
   */
  showToc?: boolean;
}) {
  const { t, locale } = useI18n();
  const reading = variant === "reading";
  const outline = useMemo(() => buildFicheOutline(content.sections), [content.sections]);
  const anchors = useMemo(() => outline.map((entry) => entry.anchor), [outline]);
  const anchorsKey = anchors.join("|");

  /**
   * Plier/déplier est un état de la VUE, pas de chaque section : un seul
   * propriétaire permet au sommaire de déplier sa cible, au lien profond
   * d'ouvrir la bonne section, et supprime un écouteur `hashchange` par section.
   * La première section reste ouverte au chargement (comportement historique).
   */
  const [openSections, setOpenSections] = useState<ReadonlySet<string>>(() => {
    const first = content.sections[0];
    return new Set(first ? [first.id] : []);
  });

  /**
   * La même instance de vue peut servir deux fiches à la suite (navigation
   * `/pathologie/a` → `/pathologie/b` sans démontage). On recale alors l'état de
   * pliage sur la nouvelle fiche pendant le rendu — pattern React documenté
   * (« ajuster un état quand une prop change »), sans effet ni frame perdue.
   */
  const [openStateKey, setOpenStateKey] = useState(anchorsKey);
  if (openStateKey !== anchorsKey) {
    setOpenStateKey(anchorsKey);
    const first = content.sections[0];
    setOpenSections(new Set(first ? [first.id] : []));
  }

  const openSection = useCallback((sectionId: string) => {
    setOpenSections((previous) =>
      previous.has(sectionId) ? previous : new Set(previous).add(sectionId),
    );
  }, []);

  const toggleSection = useCallback((sectionId: string) => {
    setOpenSections((previous) => {
      const next = new Set(previous);
      if (next.has(sectionId)) next.delete(sectionId);
      else next.add(sectionId);
      return next;
    });
  }, []);

  // Lien profond (`#fiche-section-…`) ou clic sur une entrée du sommaire : sous
  // 768 px la cible est un accordéon replié, il faut donc l'ouvrir.
  useEffect(() => {
    if (typeof window === "undefined" || !reading) return;
    const sync = () => {
      const anchor = window.location.hash.replace(/^#/, "");
      if (!anchor) return;
      const entry = outline.find((candidate) => candidate.anchor === anchor);
      if (entry) openSection(entry.id);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [anchorsKey, outline, openSection, reading]);

  return (
    <FicheReadingContext.Provider value={reading}>
      <div
        id={viewPanelId("fiche")}
        role="tabpanel"
        aria-labelledby="vue-tab-fiche"
        data-demarche-panel="fiche"
        data-fiche-variant={variant}
        className={cn(reading ? "mt-6" : "space-y-3")}
      >
        {reading ? <style>{FICHE_READING_CSS}</style> : null}
        {reading ? (
          <FicheReadingProgress
            anchors={anchors}
            label={readingLabel(locale, "readingProgress")}
          />
        ) : null}
        <div
          className={cn(
            reading &&
              showToc &&
              "xl:grid xl:grid-cols-[minmax(0,76ch)_13rem] xl:items-start xl:justify-center xl:gap-8",
          )}
        >
          <div
            data-fiche-reading-column={reading ? "" : undefined}
            className={cn(
              "min-w-0",
              reading ? "max-w-[76ch] space-y-4 text-base leading-[1.7]" : "space-y-3",
            )}
          >
            {/*
              Le sommaire intégré reste disponible quel que soit `showToc` :
              celui-ci ne pilote que le rail desktop. Sur mobile/tablette, le
              plan est replié par défaut (<details>), donc il ne coûte aucune
              hauteur tant qu'on ne l'ouvre pas.
            */}
            {reading ? (
              <FicheMobileToc entries={outline} label={readingLabel(locale, "toc")} />
            ) : null}

            {content.keywords && content.keywords.length > 0 ? (
              <section
                data-fiche-keywords
                aria-label={readingLabel(locale, "keywordsAria")}
                className={cn(
                  "rounded-[var(--radius-lg)] bg-card ring-1 ring-border",
                  reading ? "px-4 py-3.5" : "p-3.5",
                )}
              >
                <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                  {content.keywords.map((keyword) => (
                    <div key={keyword.label}>
                      <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">
                        {keyword.label}
                      </dt>
                      <dd
                        className={cn(
                          "mt-1 text-fg",
                          reading
                            ? "text-[15px] leading-[1.6] text-pretty"
                            : "text-[13px] leading-relaxed",
                        )}
                      >
                        {keyword.text}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : null}

            {content.redFlags && content.redFlags.length > 0 ? (
              <section
                data-demarche-redflags
                aria-label={t("demarche.fiche.redFlags")}
                className="rounded-[var(--radius-lg)] bg-danger/10 p-4 ring-1 ring-danger/35"
              >
                <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-danger">
                  <AlertOctagon className="size-4 shrink-0" aria-hidden />
                  {t("demarche.fiche.redFlags")}
                </h2>
                <ul className="mt-2.5 space-y-2">
                  {content.redFlags.map((flag) => (
                    <li
                      key={flag.sign}
                      className={cn(
                        "border-l-2 border-danger/40 text-fg",
                        reading ? "pl-3 text-base leading-[1.7]" : "pl-2.5 text-[12px] leading-relaxed sm:text-[13px]",
                      )}
                    >
                      <span className="font-medium">{flag.sign}</span>
                      <span className="text-muted"> — {flag.action}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <div className="rounded-[var(--radius-lg)] bg-accent/10 p-4 ring-1 ring-accent/25">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">
                {t("demarche.fiche.objective")}
              </p>
              <p className={cn("mt-1.5 text-fg", reading ? "text-base leading-[1.7]" : "text-[13px] leading-relaxed")}>
                {content.objective}
              </p>
            </div>

            {reading
              ? content.sections.map((section, index) => {
                  const entry = outline[index];
                  return entry ? (
                    <ReadingSection
                      key={section.id}
                      section={section}
                      entry={entry}
                      showPlan={showPlan}
                      open={openSections.has(section.id)}
                      onToggle={toggleSection}
                    />
                  ) : null;
                })
              : content.sections.map((section, index) => (
                  <details
                    key={section.id}
                    open={index === 0}
                    className="optimus-card group overflow-hidden p-0"
                    data-demarche-section={section.id}
                  >
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60">
                      <span className="min-w-0">
                        <h2 className="font-display text-base font-medium leading-snug text-fg">
                          {section.title}
                        </h2>
                        {section.summary ? (
                          <span className="mt-0.5 block text-xs text-subtle">{section.summary}</span>
                        ) : null}
                      </span>
                      <span
                        aria-hidden
                        className="shrink-0 text-muted transition-transform duration-200 group-open:rotate-180"
                      >
                        ▾
                      </span>
                    </summary>
                    <div className="space-y-3 border-t border-border px-4 py-4">
                      {section.blocks.map((block, blockIndex) => (
                        <Block key={blockIndex} block={block} />
                      ))}
                      {section.sources?.length ? <SectionSources section={section} /> : null}
                    </div>
                  </details>
                ))}

            {content.mnemonics.length > 0 ? (
              <section
                className="optimus-card p-4"
                data-demarche-mnemonics
                aria-label={t("demarche.fiche.mnemonics")}
              >
                <h2 className="font-display text-base font-medium">{t("demarche.fiche.mnemonics")}</h2>
                <div className="mt-3 space-y-3">
                  {content.mnemonics.map((mnemonic) => (
                    <div key={mnemonic.id} className="rounded-[var(--radius-md)] bg-secondary p-3">
                      <p className="font-mono text-sm font-semibold tracking-[0.14em] text-accent">
                        {mnemonic.label}
                      </p>
                      {mnemonic.intro ? (
                        <p className="mt-0.5 text-xs text-subtle">{mnemonic.intro}</p>
                      ) : null}
                      <ul className="mt-2 space-y-1">
                        {mnemonic.entries.map((entry, entryIndex) => (
                          <li
                            key={entryIndex}
                            className={cn(
                              "flex gap-2",
                              reading ? "text-base leading-[1.7]" : "text-[12px] leading-snug sm:text-[13px]",
                            )}
                          >
                            <span className="font-mono font-semibold text-accent">{entry.key}</span>
                            <span className="text-muted">{entry.term}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {content.sources.length > 0 ? (
              <section className="optimus-card p-4" aria-label={t("demarche.fiche.sources")}>
                <h2 className="flex items-center gap-2 font-display text-base font-medium">
                  <Link2 className="size-4 text-subtle" aria-hidden />
                  {t("demarche.fiche.sources")}
                </h2>
                <ul className="mt-3 space-y-2">
                  {content.sources.map((source) => (
                    <li
                      key={source.title}
                      className={cn(
                        "text-muted",
                        reading ? "text-base leading-relaxed" : "text-[12px] leading-relaxed",
                      )}
                    >
                      <span className="font-medium text-fg">{source.title}</span>
                      {source.url ? (
                        <>
                          {" · "}
                          <a
                            href={source.url}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="text-primary underline-offset-4 hover:underline"
                          >
                            {t("demarche.fiche.sourceLink")}
                          </a>
                        </>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {reading ? <FicheMetadata content={content} /> : null}
          </div>

          {reading && showToc ? (
            <FicheToc entries={outline} label={readingLabel(locale, "toc")} />
          ) : null}
        </div>
      </div>
    </FicheReadingContext.Provider>
  );
}
