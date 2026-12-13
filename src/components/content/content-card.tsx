import { Link } from "@tanstack/react-router";
import { ChevronRight, Clock3, Lock } from "lucide-react";
import { DeckIcon } from "@/components/deck-icon";
import { Progress } from "@/components/ui/progress";
import { SpecialtyCover } from "@/components/content/specialty-cover";
import {
  contentTypeToVariant,
  specialtyToVariant,
} from "@/components/content/specialty-variant";
import { cn } from "@/lib/utils";
import { KIND_META, LEVEL_LABEL, type ContentItem, type ContentLink } from "@/lib/library/content-index";
import { detectPreferredCurrency, formatPrice, PRICES_MGA } from "@/content/pricing";

const TONE: Record<string, string> = {
  primary: "bg-primary-soft text-primary",
  accent: "bg-accent/15 text-accent",
  info: "bg-primary-soft text-primary",
  neutral: "bg-secondary text-muted",
};

export function TypeBadge({ kind, className }: { kind: ContentItem["kind"]; className?: string }) {
  const meta = KIND_META[kind];
  return (
    <span className={cn("optimus-type-badge", TONE[meta.tone], className)}>
      <span aria-hidden>{meta.emoji}</span>
      {meta.short}
    </span>
  );
}

function ContentLinkWrap({
  link,
  className,
  children,
  ariaLabel,
}: {
  link: ContentLink;
  className?: string;
  children: React.ReactNode;
  ariaLabel?: string;
}) {
  if (link.to === "/parcours/$deckId") {
    return (
      <Link to={link.to} params={link.params} className={className} aria-label={ariaLabel}>
        {children}
      </Link>
    );
  }
  if (link.to === "/cas/$caseId") {
    return (
      <Link to={link.to} params={link.params} className={className} aria-label={ariaLabel}>
        {children}
      </Link>
    );
  }
  if (link.to === "/demarche/$id") {
    return (
      <Link to={link.to} params={link.params} className={className} aria-label={ariaLabel}>
        {children}
      </Link>
    );
  }
  return (
    <Link to={link.to} className={className} aria-label={ariaLabel}>
      {children}
    </Link>
  );
}

export function ContentCard({
  item,
  progress,
  className,
  /** Masque la spécialité dans le footer (utile quand elle est déjà dans l'en-tête de groupe). */
  showSpecialty = true,
  /** Habillage « bibliothèque » : filet doré + halo accent au survol. */
  premium = false,
  /** Badge « Nouveau » : contenu débloqué jamais exploré par ce profil (D38). */
  isNew = false,
  /**
   * LOT 17 — bande d'illustration de 96 px en haut de carte, déduite de la
   * spécialité (repli `generique`). `false` la retire : aucune carte n'a
   * aujourd'hui d'image de contenu (`ContentItem` n'expose pas de champ
   * `image`), ce verrou est donc au niveau de l'appelant — une future carte
   * illustrée passerait `cover={false}` pour ne pas doubler le visuel.
   */
  cover = true,
}: {
  item: ContentItem;
  progress?: number;
  className?: string;
  showSpecialty?: boolean;
  premium?: boolean;
  isNew?: boolean;
  cover?: boolean;
}) {
  const meta = KIND_META[item.kind];
  const showProgress = typeof progress === "number" && progress > 0;
  /**
   * LOT 17 (correctif contrôle visuel `/bibliotheque`) — la spécialité décide du
   * dessin quand elle est RECONNUE ; sinon le TYPE de contenu prend le relais.
   *
   * Le repli ne peut pas se contenter de tester `item.specialty` : les trois
   * cartes « Outils » portent la pseudo-spécialité `"Outils"`, qui existe mais
   * tombe en `generique`. Les trois affichaient donc la même illustration
   * neutre (croix + lignes de manuel) — c'est précisément le motif répété
   * signalé. On teste donc la VARIANTE, pas la présence du libellé.
   *
   * `ContentItem` n'expose pas de champ `type` : le type de contenu est `kind`
   * (`deck | case | diagnostic | tool`), que `contentTypeToVariant` accepte.
   */
  const specialtyVariant = specialtyToVariant(item.specialty);
  const coverVariant =
    specialtyVariant !== "generique" ? specialtyVariant : contentTypeToVariant(item.kind);

  return (
    <ContentLinkWrap
      link={item.link}
      ariaLabel={`${meta.label} — ${item.title}`}
      className={cn(
        "optimus-card optimus-interactive-card group flex h-full flex-col p-4 text-left active:scale-[0.99]",
        premium && !item.locked && "optimus-interactive-card--premium",
        className,
      )}
    >
      {/* Bande d'illustration : `-mx-4 -mt-4` la fait affleurer les bords de la
          carte (le rembourrage de la carte est `p-4`), le rayon supérieur est
          hérité du rayon de la carte. Décorative : le titre de la carte porte
          déjà l'information, la bande ne doit rien annoncer en double. */}
      {cover ? (
        <div
          data-content-cover={coverVariant}
          className="-mx-4 -mt-4 mb-3 h-24 shrink-0 overflow-hidden rounded-t-[var(--radius-lg)]"
        >
          <SpecialtyCover
            specialty={item.specialty}
            variant={coverVariant}
            decorative
            className="h-full w-full"
          />
        </div>
      ) : null}
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "optimus-card-icon flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] shadow-[var(--shadow-border)]",
            item.locked ? "bg-secondary text-muted" : TONE[meta.tone],
            /* Habillage Bibliothèque : tuile d'icône or (cohérence avec la pastille
               de groupe monochrome). N'affecte que les cartes `premium`. */
            premium && !item.locked && "optimus-card-icon--gold",
          )}
        >
          {item.emoji ? (
            <span className="text-lg" aria-hidden>
              {item.emoji}
            </span>
          ) : (
            <DeckIcon name={item.icon} />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <TypeBadge kind={item.kind} />
            {item.level ? (
              <span className="optimus-type-badge bg-secondary text-muted">
                {LEVEL_LABEL[item.level]}
              </span>
            ) : null}
            {item.locked ? (
              <span className="optimus-type-badge bg-secondary text-muted">
                <Lock className="size-3" aria-hidden />
                Débloquer
              </span>
            ) : null}
            {item.locked && item.kind === "deck" ? (
              <span className="optimus-type-badge bg-primary-soft text-primary">
                {formatPrice(PRICES_MGA.deck, detectPreferredCurrency())}
              </span>
            ) : null}
            {isNew && !item.locked ? (
              <span className="optimus-type-badge bg-warn/15 text-warn">Nouveau</span>
            ) : null}
          </div>
          <h3 className="mt-2 truncate font-display text-lg font-medium tracking-tight text-fg">
            {item.title}
          </h3>
          <p className="mt-0.5 line-clamp-2 text-sm leading-relaxed text-muted">{item.subtitle}</p>
        </div>

        <ChevronRight className="optimus-chevron mt-1 size-5 shrink-0 text-subtle" aria-hidden />
      </div>

      <div className="mt-auto flex items-center gap-3 pt-3 text-xs text-muted">
        {showSpecialty ? (
          <>
            <span className="truncate">{item.specialty}</span>
            <span className="text-border-strong" aria-hidden>
              ·
            </span>
          </>
        ) : null}
        <span className="shrink-0">{item.metric}</span>
        <span className="ml-auto flex shrink-0 items-center gap-1">
          <Clock3 className="size-3.5" aria-hidden />
          {item.minutes} min
        </span>
      </div>

      {showProgress ? (
        /* A11Y-6 — <div> (et non <span>) : la barre rendue par <Progress> est un
           bloc, un span ne peut pas l'envelopper sans DOM invalide. */
        <div className="mt-3 flex items-center gap-2">
          <Progress
            className="h-1.5 flex-1"
            value={progress}
            barClassName="optimus-progress-fill"
            ariaLabel={`Avancement — ${item.title}`}
          />
          <span className="optimus-kpi font-mono text-[11px] tabular-nums">{progress}%</span>
        </div>
      ) : null}
    </ContentLinkWrap>
  );
}
