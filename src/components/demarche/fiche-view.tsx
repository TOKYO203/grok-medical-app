import { useEffect, useState } from "react";
import {
  AlertOctagon,
  BookMarked,
  CheckCircle2,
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
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { CalloutTone, FicheBlock, FicheContent, FicheSection } from "@/core/demarche";
import { demarchePart, resolveSectionPart } from "@/core/demarche-plan";
import { useI18n, type Locale } from "@/i18n";
import { formatFullDate } from "@/i18n/format";
import { cn } from "@/lib/utils";
import { FICHE_READ_XP } from "@/state/fiche-read";
import { useOptimus } from "@/state/store";
import { buildFicheOutline, type FicheOutlineEntry } from "./fiche-outline";
import { readingLabel, revisionText } from "./fiche-read-labels";
import { FICHE_READING_CSS } from "./fiche-reading-css";
import { FicheToc } from "./fiche-toc";
import { SectionPlanEyebrow } from "./plan-nav";
import { viewPanelId } from "./view-tabs";

const TONE_META: Record<
  CalloutTone,
  { labelKey: string; icon: LucideIcon; frame: string; iconClass: string }
> = {
  urgence: {
    labelKey: "demarche.tone.urgence",
    icon: AlertOctagon,
    frame: "bg-danger/10 ring-1 ring-danger/30",
    iconClass: "text-danger",
  },
  prudence: {
    labelKey: "demarche.tone.prudence",
    icon: ShieldAlert,
    frame: "bg-warn/10 ring-1 ring-warn/35",
    iconClass: "text-warn",
  },
  reflexe: {
    labelKey: "demarche.tone.reflexe",
    icon: Zap,
    frame: "bg-primary-soft ring-1 ring-primary/25",
    iconClass: "text-primary",
  },
  retenir: {
    labelKey: "demarche.tone.retenir",
    icon: BookMarked,
    frame: "bg-accent/10 ring-1 ring-accent/30",
    iconClass: "text-accent",
  },
  memo: {
    labelKey: "demarche.tone.memo",
    icon: Lightbulb,
    frame: "bg-surface ring-1 ring-border",
    iconClass: "text-muted",
  },
};

/**
 * Liste : le libellé en tête d'item (« CGR : … ») est mis en avant pour rendre
 * les longues listes scannables, sans toucher au contenu éditorial. Seule la
 * partie AVANT le premier « : » court est stylée ; un item sans libellé reste
 * affiché tel quel.
 */
function LeadLabel({ text }: { text: string }) {
  const sep = text.indexOf(" : ");
  if (sep > 0 && sep <= 60) {
    return (
      <span>
        <span className="font-medium text-fg">{text.slice(0, sep)}</span>
        <span className="text-fg/90">{text.slice(sep)}</span>
      </span>
    );
  }
  return <span>{text}</span>;
}

function Block({ block, reading }: { block: FicheBlock; reading: boolean }) {
  const { t } = useI18n();

  if (block.type === "paragraph") {
    return (
      <p
        className={cn(
          "text-fg/90",
          reading
            ? "type-body max-w-[68ch] leading-[1.75]"
            : "type-body-sm max-w-[68ch]",
        )}
      >
        {block.text}
      </p>
    );
  }

  if (block.type === "list") {
    return (
      <ul className={cn("space-y-1.5", reading && "max-w-[68ch]")}>
        {block.items.map((item, index) => (
          <li
            key={index}
            className={cn(
              "flex gap-2 text-fg/90",
              reading ? "type-body leading-[1.75]" : "type-body-sm",
            )}
          >
            <span
              aria-hidden
              className={cn("shrink-0 rounded-full bg-accent", reading ? "mt-[0.6em] size-1.5" : "mt-1.5 size-1.5")}
            />
            <LeadLabel text={item} />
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
      <figure className="w-full overflow-hidden rounded-[var(--radius-md)] bg-secondary ring-1 ring-border">
        <img
          src={block.src}
          alt={block.alt}
          loading="lazy"
          decoding="async"
          className="block aspect-[1100/560] max-h-[26rem] w-full object-contain"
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
        <p className="type-micro text-subtle">{t(meta.labelKey)}</p>
      </div>
      <p
        className={cn(
          "mt-1.5 font-semibold leading-snug text-fg",
          reading ? "type-body" : "type-body-sm",
        )}
      >
        {block.title}
      </p>
      <p
        className={cn(
          "mt-1 text-fg/90",
          reading ? "type-body max-w-[68ch] leading-[1.75]" : "type-body-sm",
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
      <p className="type-micro text-subtle">
        {t("demarche.fiche.sectionSources")}
      </p>
      <ul className="mt-1 space-y-0.5">
        {section.sources.map((source) => (
          <li key={source.id} className="type-body-sm leading-snug text-muted">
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
 */
function ReadingSection({
  section,
  entry,
  showPlan,
}: {
  section: FicheSection;
  entry: FicheOutlineEntry;
  showPlan: boolean;
}) {
  const { locale } = useI18n();
  // LOT 9 — une section qui porte une image s'ouvre par défaut sous 768 px :
  // sans cela, les 25 fiches illustrées gardaient leur figure repliée et
  // l'image n'était jamais visible sur mobile. Le rendu ≥ 768 px est un flux
  // continu : `open` n'y a aucun effet.
  const hasImage = section.blocks.some((block) => block.type === "image");
  const [open, setOpen] = useState(entry.index === 0 || hasImage);
  const headingId = `${entry.anchor}-heading`;
  const panelId = `${entry.anchor}-panel`;
  // Une fiche au plan explicite porte ses propres numéros (I à V) ; une fiche
  // historique garde la numérotation générée depuis l'index.
  const part = resolveSectionPart(section);
  const partDef = part ? demarchePart(part) : null;
  const numeral = section.part && partDef ? partDef.numeral : entry.number;

  // Sommaire mobile : sous 768 px la section est un accordéon. Un clic sur une
  // ancre du plan doit donc OUVRIR la section visée, sinon le lien mène à un
  // titre replié. On écoute le hash pour couvrir aussi l'arrivée par lien
  // profond.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sync = () => {
      if (window.location.hash === `#${entry.anchor}`) setOpen(true);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [entry.anchor]);

  return (
    <section
      id={entry.anchor}
      data-demarche-section={section.id}
      data-demarche-part={part ?? undefined}
      aria-labelledby={headingId}
      className="scroll-mt-24 border-t border-border pt-8 first:border-t-0 first:pt-0"
    >
      {showPlan && section.part && part ? (
        <SectionPlanEyebrow partId={part} />
      ) : null}
      <div className="mt-2 flex items-start justify-between gap-3">
        <h2
          id={headingId}
          className="type-title flex min-w-0 flex-wrap items-baseline gap-x-2 text-xl font-medium leading-snug text-fg md:text-2xl"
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
          onClick={() => setOpen((value) => !value)}
          className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-muted transition-colors hover:bg-secondary hover:text-fg md:hidden"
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
        <p className="type-body-sm mt-1.5 max-w-[68ch] leading-snug text-muted">{section.summary}</p>
      ) : null}

      <div
        id={panelId}
        data-fiche-section-panel
        className={cn("mt-3 space-y-5", !open && "hidden md:block")}
      >
        {section.blocks.map((block, blockIndex) => (
          <Block key={blockIndex} block={block} reading />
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
                <p className="type-micro text-accent">
                  {adaptation.country}
                </p>
                {adaptation.programme ? (
                  <p className="type-body-sm mt-0.5 font-medium text-fg">{adaptation.programme}</p>
                ) : null}
                {adaptation.note ? (
                  <p className="type-body-sm mt-1 max-w-[68ch] text-fg/90">{adaptation.note}</p>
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
          <p className="type-micro flex items-center gap-1.5 text-subtle">
            <Pill className="size-3.5 shrink-0" aria-hidden />
            {readingLabel(locale, "dosagePolicy")}
          </p>
          <p className="type-body-sm mt-1 text-muted">{dosagePolicy}</p>
        </div>
      ) : null}

      {disclaimer ? (
        <div data-demarche-disclaimer className="flex gap-2">
          <Info className="mt-0.5 size-3.5 shrink-0 text-subtle" aria-hidden />
          <div className="min-w-0">
            <p className="type-micro text-subtle">
              {readingLabel(locale, "disclaimer")}
            </p>
            <p className="type-body-sm mt-0.5 text-muted">{disclaimer}</p>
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
 * Schémas d'ouverture ORIGINAUX du dépôt (`public/content/images/*.svg`,
 * CC BY 4.0, signature « Optimus · schéma original » portée dans le fichier).
 * L'appariement se fait par SLUG EXACT : une fiche absente de cette table
 * n'affiche aucun visuel d'ouverture — jamais d'image inventée ni empruntée.
 * `alt` reprend le `<title>`/`<desc>` du SVG, il n'ajoute aucun fait médical.
 */
type FicheOpeningVisual = { src: string; alt: string; width: number; height: number };

const FICHE_OPENING_VISUALS: Record<string, FicheOpeningVisual[]> = {
  eclampsie: [
    {
      src: "/content/images/eclampsie-physiopathologie.svg",
      alt: "Physiopathologie de l'éclampsie : schéma en quatre étapes — placentation anormale, ischémie placentaire, dysfonction endothéliale, puis atteintes cérébrale, hépatique, rénale et coagulation.",
      width: 1000,
      height: 540,
    },
    {
      src: "/content/images/eclampsie-prise-en-charge.svg",
      alt: "Prise en charge de la crise d'éclampsie : algorithme en cinq gestes — protéger, administrer le sulfate de magnésium, contrôler la pression artérielle, faire le bilan et surveiller le fœtus, puis extraire dans les 24 heures.",
      width: 1100,
      height: 620,
    },
  ],
  "etat-de-choc": [
    {
      src: "/content/images/choc-4-familles.svg",
      alt: "État de choc : les quatre familles (hypovolémique, cardiogénique, obstructif, distributif), leur indice clinique et le geste spécifique de chacune.",
      width: 1100,
      height: 560,
    },
  ],
  "hemorragies-delivrance": [
    {
      src: "/content/images/hpp-4t.svg",
      alt: "Hémorragie du post-partum : les quatre causes en 4 T — tonus, tissu, traumatisme, thrombine — chacune avec son geste, dans une prise en charge où réanimation et hémostase avancent en parallèle.",
      width: 1100,
      height: 560,
    },
  ],
};

/**
 * Une fiche a-t-elle un visuel éditorial en ouverture ?
 *
 * Deux sources, et deux seulement :
 *  - un des schémas ORIGINAUX appariés par slug (`FICHE_OPENING_VISUALS`,
 *    quatre fichiers pour trois fiches) ;
 *  - un bloc `image` dans une section (les fiches illustrées du corpus).
 *
 * Le médaillon décoratif de l'en-tête ne s'affiche QUE si cette fonction
 * renvoie `false` : jamais deux visuels d'ouverture concurrents, et aucune
 * illustration inventée pour une fiche qui n'en a pas.
 */
export function ficheHasOpeningVisual(
  slug: string | undefined,
  sections: readonly FicheSection[],
): boolean {
  if (slug && (FICHE_OPENING_VISUALS[slug]?.length ?? 0) > 0) return true;
  return sections.some((section) => section.blocks.some((block) => block.type === "image"));
}


/**
 * Vue « Fiche » — partagée par la démarche enrichie (`compact`) et la fiche de
 * nosographie (`reading`, page de lecture de référence).
 *
 * `reading` ajoute, sans changer le contenu éditorial :
 *   • un sommaire sticky ≥ 1024 px avec `aria-current` au défilement ;
 *   • le flux continu ≥ 768 px (accordéons sous ce seuil) ;
 *   • la numérotation romaine générée depuis l'index ;
 *   • les tableaux empilés en cartes libellé/valeur < 640 px ;
 *   • les champs `disclaimer` / `dosagePolicy` / `localAdaptations` / `updatedAt`.
 *
 * `compact` conserve le rendu historique de `/demarche/$id` à l'identique.
 */
export function FicheView({
  content,
  slug,
  variant = "compact",
  showToc = true,
  showPlan = false,
}: {
  content: FicheContent;
  /**
   * Lot 13 (M1) — identité persistée de la fiche (« fiche lue »). Sans slug,
   * aucun suivi de lecture n'est proposé : le composant reste purement
   * documentaire (aperçus, sujets sans identité stable).
   */
  slug?: string;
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
  const outline = buildFicheOutline(content.sections);
  const markFicheRead = useOptimus((s) => s.markFicheRead);
  const fichesRead = useOptimus((s) => s.fichesRead);
  // Anti-triche : lecture = ACTION explicite. Le défilement ne crédite rien.
  const read = slug ? Boolean(fichesRead[slug]) : false;
  const [readAnnounce, setReadAnnounce] = useState("");

  function handleMarkRead() {
    if (!slug || read) return;
    const result = markFicheRead(slug, { xp: FICHE_READ_XP });
    if (!result.credited) return;
    setReadAnnounce(t("demarche.fiche.readCredit", { xp: result.xp }));
    toast.success(t("demarche.fiche.doneTitle", { xp: result.xp }));
  }
  const openingVisuals = reading ? (FICHE_OPENING_VISUALS[content.slug] ?? []) : [];

  return (
    <div
      id={viewPanelId("fiche")}
      role="tabpanel"
      aria-labelledby="vue-tab-fiche"
      data-demarche-panel="fiche"
      data-fiche-variant={variant}
      className={cn(reading ? "mt-6" : "space-y-3")}
    >
      {reading ? <style>{FICHE_READING_CSS}</style> : null}
      <div
        className={cn(
          reading &&
            showToc &&
            "lg:grid lg:grid-cols-[minmax(0,76ch)_13rem] lg:items-start lg:justify-center lg:gap-8",
        )}
      >
        <div
          data-fiche-reading-column={reading ? "" : undefined}
          className={cn(
            "min-w-0",
            reading
              ? "max-w-[76ch] space-y-5 rounded-[var(--radius-xl)] p-4 shadow-[var(--shadow-border)] sm:p-6 lg:p-8"
              : "space-y-3",
          )}
        >
          {/* Visuel d'ouverture — uniquement les schémas ORIGINAUX du dépôt,
              appariés par slug EXACT. Une fiche sans schéma n'affiche RIEN :
              aucune image n'est inventée ni empruntée pour « faire joli ». */}
          {reading && openingVisuals.length > 0 ? (
            <div
              data-fiche-opening-visual
              className={cn("grid gap-3", openingVisuals.length > 1 && "sm:grid-cols-2")}
            >
              {openingVisuals.map((visual) => (
                <figure
                  key={visual.src}
                  className="overflow-hidden rounded-[var(--radius-md)] bg-secondary ring-1 ring-border"
                >
                  <img
                    src={visual.src}
                    alt={visual.alt}
                    width={visual.width}
                    height={visual.height}
                    loading="eager"
                    decoding="async"
                    className="block h-auto w-full"
                  />
                </figure>
              ))}
            </div>
          ) : null}

          {/* L'objectif est la PROMESSE de lecture : il passe avant les
              mots-clés et les drapeaux rouges, qui le détaillent. */}
          <div className="rounded-[var(--radius-lg)] bg-accent/10 p-4 ring-1 ring-accent/25">
            <p className="type-micro text-subtle">{t("demarche.fiche.objective")}</p>
            <p
              className={cn(
                "mt-1.5 max-w-[68ch] text-fg",
                reading ? "type-body leading-[1.75]" : "type-body-sm",
              )}
            >
              {content.objective}
            </p>
          </div>

          {content.keywords && content.keywords.length > 0 ? (
            <section
              data-fiche-keywords
              aria-label="Mots-clés de la fiche"
              className="grid gap-3 sm:grid-cols-2"
            >
              {content.keywords.map((keyword) => (
                <article
                  key={keyword.label}
                  className="rounded-[var(--radius-lg)] bg-card p-3.5 ring-1 ring-border"
                >
                  <p className="type-micro text-accent">{keyword.label}</p>
                  <p
                    className={cn(
                      "mt-1.5 max-w-[68ch] text-fg",
                      reading ? "type-body leading-[1.75]" : "type-body-sm",
                    )}
                  >
                    {keyword.text}
                  </p>
                </article>
              ))}
            </section>
          ) : null}

          {content.redFlags && content.redFlags.length > 0 ? (
            <section
              data-demarche-redflags
              aria-label={t("demarche.fiche.redFlags")}
              className="rounded-[var(--radius-lg)] bg-danger/10 p-4 ring-1 ring-danger/35"
            >
              <h2 className="type-micro flex items-center gap-2 text-danger">
                <AlertOctagon className="size-4 shrink-0" aria-hidden />
                {t("demarche.fiche.redFlags")}
              </h2>
              <ul className="mt-2.5 space-y-2">
                {content.redFlags.map((flag) => (
                  <li
                    key={flag.sign}
                    className={cn(
                      "border-l-2 border-danger/40 text-fg",
                      reading ? "type-body pl-3 leading-[1.75]" : "type-body-sm pl-2.5",
                    )}
                  >
                    <span className="font-medium">{flag.sign}</span>
                    <span className="text-fg/80"> — {flag.action}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {read ? (
            <p
              data-fiche-read-badge
              className="inline-flex w-fit items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-primary ring-1 ring-primary/25"
            >
              <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />
              {t("demarche.fiche.readBadge")}
            </p>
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
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-secondary/40">
                    <span className="min-w-0">
                      <span className="block font-display text-base font-medium leading-snug text-fg">
                        {section.title}
                      </span>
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
                      <Block key={blockIndex} block={block} reading={false} />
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
                            reading ? "type-body leading-[1.75]" : "type-body-sm leading-snug",
                          )}
                        >
                          <span className="font-mono font-semibold text-accent">{entry.key}</span>
                          <span className="text-fg/90">{entry.term}</span>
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
                      reading ? "type-body" : "type-body-sm",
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

          {slug ? (
            <section
              data-fiche-read-cta
              aria-labelledby="fiche-read-cta-title"
              className="rounded-[var(--radius-lg)] bg-card p-4 shadow-[var(--shadow-border)]"
            >
              <h2
                id="fiche-read-cta-title"
                className="flex items-center gap-2 font-display text-base font-medium text-fg"
              >
                <CheckCircle2
                  className={cn("size-4 shrink-0", read ? "text-primary" : "text-muted")}
                  aria-hidden
                />
                {t("demarche.fiche.doneTitle", { xp: FICHE_READ_XP })}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {t("demarche.fiche.readHint")}
              </p>
              <Button
                className="mt-3"
                variant={read ? "secondary" : "default"}
                onClick={handleMarkRead}
                disabled={read}
              >
                {read ? t("demarche.fiche.alreadyRead") : t("demarche.fiche.markRead")}
              </Button>
              {/* Annonce du gain : la confirmation visuelle (toast) n'est pas
                  perçue par un lecteur d'écran, cette zone l'est. */}
              <p role="status" aria-live="polite" className="mt-2 text-xs font-medium text-primary">
                {readAnnounce}
              </p>
            </section>
          ) : null}

          {reading ? <FicheMetadata content={content} /> : null}
        </div>

        {reading && showToc ? (
          <FicheToc entries={outline} label={readingLabel(locale, "toc")} />
        ) : null}
      </div>
    </div>
  );
}
