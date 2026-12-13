import { useEffect, useMemo } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Circle,
  Library,
} from "lucide-react";
import { Page, PageHeader, SectionTitle, Shell } from "@/components/shell";
import { useI18n } from "@/i18n";
import {
  collectionMilestones,
  collectionStats,
  readFichesList,
  slugToTitle,
  type FicheReadLog,
} from "@/lib/collection";
import { cn } from "@/lib/utils";
import { useOptimus } from "@/state/store";

export const Route = createFileRoute("/collection")({ component: CollectionPage });

/**
 * « Ma collection » — la boucle de collection du Lot 15.
 *
 * Tout vient de `fichesRead` (journal local slug → jour) : aucun compteur n'est
 * estimé, aucune requête n'est faite pour un titre. Le squelette couvre le
 * temps d'hydratation (SSR sans données persistées) : rien ne « flashe » des
 * chiffres faux avant la lecture du stockage local.
 */
function CollectionPage() {
  const hydrated = useOptimus((state) => state.hydrated);
  const finishHydration = useOptimus((state) => state.finishHydration);
  const fichesRead = useOptimus((state) => state.fichesRead);

  // Même filet de sécurité que l'accueil : si la restauration des licences
  // traîne, on ne laisse pas la page en squelette indéfiniment.
  useEffect(() => {
    const fallback = window.setTimeout(() => finishHydration(), 250);
    return () => window.clearTimeout(fallback);
  }, [finishHydration]);

  return (
    <Shell title="Ma collection">
      <Page
        header={
          <PageHeader
            kicker="Lecture"
            title="Ma collection"
            description="Chaque fiche ouverte et marquée comme lue est datée sur cet appareil. Rien n'est estimé, rien n'est inventé."
          />
        }
      >
        <Link
          to="/"
          className="inline-flex min-h-[44px] items-center gap-2 text-sm text-muted transition-colors hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Retour à l’accueil
        </Link>

        {hydrated ? (
          <CollectionBody fichesRead={fichesRead} />
        ) : (
          <CollectionSkeleton />
        )}
      </Page>
    </Shell>
  );
}

function CollectionBody({ fichesRead }: { fichesRead: FicheReadLog }) {
  const { locale } = useI18n();
  const { stats, milestones, list } = useMemo(() => {
    const now = Date.now();
    const nextStats = collectionStats(fichesRead, now);
    return {
      stats: nextStats,
      milestones: collectionMilestones(nextStats.total),
      list: readFichesList(fichesRead),
    };
  }, [fichesRead]);

  return (
    <div className="mt-5 space-y-6">
      {/* Compteurs — chaque valeur est lue dans le journal, jamais estimée. */}
      <section aria-labelledby="collection-counters-title">
        <h2 id="collection-counters-title" className="sr-only">
          Mes compteurs de lecture
        </h2>
        <div className="grid grid-cols-3 gap-2">
          <Counter
            label="Fiches lues"
            value={stats.total}
            singular="fiche lue"
            plural="fiches lues"
          />
          <Counter
            label="Cette semaine"
            value={stats.thisWeek}
            singular="fiche cette semaine"
            plural="fiches cette semaine"
          />
          <Counter
            label="Ce mois"
            value={stats.thisMonth}
            singular="fiche ce mois-ci"
            plural="fiches ce mois-ci"
          />
        </div>
        <p className="mt-2 text-xs leading-relaxed text-muted">
          {stats.firstReadAt
            ? `Première fiche lue le ${formatReadDate(stats.firstReadAt, locale)}.`
            : "Aucune fiche lue pour l’instant."}
        </p>
      </section>

      {/* Jalons — l'état est écrit en toutes lettres, pas seulement coloré. */}
      <section aria-label="Jalons de collection">
        <SectionTitle kicker="Jalons" title="Étapes de collection" />
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {milestones.map((milestone) => (
            <li
              key={milestone.target}
              className={cn(
                "flex min-h-[44px] flex-col justify-center rounded-[var(--radius-lg)] px-3 py-2 shadow-[var(--shadow-border)]",
                milestone.reached
                  ? "bg-primary-soft text-primary"
                  : "bg-secondary text-muted",
              )}
            >
              <span className="inline-flex items-center gap-1.5 text-sm font-medium">
                {milestone.reached ? (
                  <CheckCircle2 className="size-4 shrink-0" aria-hidden />
                ) : (
                  <Circle className="size-4 shrink-0" aria-hidden />
                )}
                {milestone.target} {milestone.target > 1 ? "fiches" : "fiche"}
              </span>
              <span className="mt-0.5 text-xs">
                {milestone.reached
                  ? "Atteint"
                  : `${milestone.remaining} restante${milestone.remaining > 1 ? "s" : ""}`}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* Liste des fiches lues — sémantique, liens de 44 px minimum. */}
      <section aria-label="Fiches lues, de la plus récente à la plus ancienne">
        <SectionTitle
          kicker="Historique"
          title="Fiches lues"
          action={
            <span className="text-xs text-muted">
              {list.length} fiche{list.length === 1 ? "" : "s"}
            </span>
          }
        />

        {list.length === 0 ? (
          <div className="rounded-[var(--radius-xl)] bg-card p-6 text-center shadow-[var(--shadow-border)]">
            <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-secondary text-primary">
              <BookOpen className="size-6" strokeWidth={1.7} aria-hidden />
            </span>
            <p className="mt-3 text-sm font-medium">Aucune fiche lue pour l’instant</p>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-muted">
              Ouvre une fiche de la bibliothèque et marque-la comme lue : elle apparaîtra ici,
              avec sa date.
            </p>
            <Link
              to="/bibliotheque"
              className="mt-4 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[var(--radius-md)] bg-primary px-4 py-2 text-sm font-medium text-primary-fg transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70"
            >
              <Library className="size-4" aria-hidden />
              Parcourir la bibliothèque
            </Link>
          </div>
        ) : (
          <ul className="flex flex-col gap-2" aria-label="Fiches lues">
            {list.map(({ slug, date }) => {
              const content = <ReadFicheLabel slug={slug} date={date} locale={locale} />;
              return (
                <li key={slug}>
                  {/*
                    Règle de routage : le journal de lecture ne distingue pas les
                    deux familles de fiches. Un identifiant de démarche commence
                    par `DX-` (ex. `DX-THORAX-001`, casse indifférente) et se
                    consulte via `/demarche/$id` (le slug sert d'id) ; tout autre
                    slug est une fiche de pathologie → `/pathologie/$slug`.
                    Sans cette distinction, une démarche lue pointerait vers une
                    route de pathologie inexistante (404).
                  */}
                  {slug.toUpperCase().startsWith("DX-") ? (
                    <Link
                      to="/demarche/$id"
                      params={{ id: slug }}
                      className={readFicheLinkClass}
                    >
                      {content}
                    </Link>
                  ) : (
                    <Link
                      to="/pathologie/$slug"
                      params={{ slug }}
                      className={readFicheLinkClass}
                    >
                      {content}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

/**
 * Classes communes aux deux destinations d'une fiche lue (pathologie ou
 * démarche) : la cible change, l'apparence et la zone cliquable restent
 * identiques (44 px minimum).
 */
const readFicheLinkClass =
  "group flex min-h-[44px] items-center gap-3 rounded-[var(--radius-lg)] bg-card px-4 py-3 shadow-[var(--shadow-border)] transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70";

/** Contenu visuel d'une ligne de fiche lue, partagé par les deux liens. */
function ReadFicheLabel({
  slug,
  date,
  locale,
}: {
  slug: string;
  date: string;
  locale: string;
}) {
  return (
    <>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
        <BookOpen className="size-4" strokeWidth={1.7} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-fg">{slugToTitle(slug)}</span>
        <span className="mt-0.5 block text-xs text-muted">
          Lue le <time dateTime={date}>{formatReadDate(date, locale)}</time>
        </span>
      </span>
      <ChevronRight
        className="size-4 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5"
        aria-hidden
      />
    </>
  );
}

/** Compteur accessible : le groupe porte le nom complet, le visuel est décoratif. */
function Counter({
  label,
  value,
  singular,
  plural,
}: {
  label: string;
  value: number;
  singular: string;
  plural: string;
}) {
  return (
    <div
      role="group"
      aria-label={`${value} ${value === 1 ? singular : plural}`}
      className="flex min-h-[44px] flex-col justify-center rounded-[var(--radius-lg)] bg-card px-3 py-2.5 shadow-[var(--shadow-border)]"
    >
      <span aria-hidden className="font-display text-2xl font-medium tabular-nums text-fg">
        {value}
      </span>
      <span aria-hidden className="mt-0.5 text-[11px] leading-snug text-muted">
        {label}
      </span>
    </div>
  );
}

function CollectionSkeleton() {
  return (
    <div className="mt-5 space-y-6">
      <p className="sr-only" role="status">
        Chargement de votre collection…
      </p>
      <div aria-hidden className="animate-pulse space-y-6">
        <div className="grid grid-cols-3 gap-2">
          {[0, 1, 2].map((index) => (
            <div
              key={index}
              className="h-16 rounded-[var(--radius-lg)] bg-secondary shadow-[var(--shadow-border)]"
            />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {[0, 1, 2, 3, 4].map((index) => (
            <div
              key={index}
              className="h-14 rounded-[var(--radius-lg)] bg-secondary shadow-[var(--shadow-border)]"
            />
          ))}
        </div>
        <div className="space-y-2">
          {[0, 1, 2].map((index) => (
            <div
              key={index}
              className="h-16 rounded-[var(--radius-lg)] bg-secondary shadow-[var(--shadow-border)]"
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Jour ISO local → date longue localisée. Le rendu a lieu après hydratation. */
function formatReadDate(dayKey: string, locale: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  if (!match) return dayKey;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(date.getTime())) return dayKey;
  try {
    return date.toLocaleDateString(locale, {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  } catch {
    return dayKey;
  }
}
