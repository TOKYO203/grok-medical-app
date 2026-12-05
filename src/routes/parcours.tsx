import { useMemo } from "react";
import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2, Layers3, Lock } from "lucide-react";
import { ContentCard } from "@/components/content/content-card";
import { DeckIcon } from "@/components/deck-icon";
import { Page, PageHeader, SectionTitle, Shell } from "@/components/shell";
import { ScrollToTopButton } from "@/components/scroll-to-top";
import { buildContentIndex } from "@/lib/library/content-index";
import { Progress } from "@/components/ui/progress";
import { BUILTIN_DECKS, YEARS } from "@/content/catalog";
import { detectPreferredCurrency, formatPrice, PRICES_MGA } from "@/content/pricing";
import { deckMastery, deckProgressPct } from "@/core/mastery";
import { STUDY_LEVEL_LABEL } from "@/core/types";
import { seedBuiltinDecks } from "@/state/builtin-decks";
import { hasAccess, useAllDecks, useOptimus } from "@/state/store";
import { CurriculumTree } from "@/components/curriculum-tree";
import { listCurricula } from "@/content/curriculum";
import type { CurriculumSpecialty, Level } from "@/core/curriculum";

// G51 — code-splitting : le store ne charge plus le catalogue ; cette route
// sème le cache des decks intégrés (évalué côté serveur comme côté client).
seedBuiltinDecks(BUILTIN_DECKS);

export const Route = createFileRoute("/parcours")({ component: ParcoursPage });

/** Nombre de decks réellement rattachés à une spécialité. */
function deckCountOf(specialty: CurriculumSpecialty): number {
  return specialty.branches.reduce((sum, branch) => sum + branch.decks.length, 0);
}

/** Spécialités mises en tête, dans cet ordre ; le reste trié par volume de decks. */
const SPECIALTY_PRIORITY = ["cardio", "fondamentaux"];

const ORDERED_CURRICULA: CurriculumSpecialty[] = [...listCurricula()].sort((a, b) => {
  const ai = SPECIALTY_PRIORITY.indexOf(a.id);
  const bi = SPECIALTY_PRIORITY.indexOf(b.id);
  if (ai !== -1 || bi !== -1) {
    if (ai === -1) return 1;
    if (bi === -1) return -1;
    return ai - bi;
  }
  return deckCountOf(b) - deckCountOf(a) || a.label.localeCompare(b.label);
});

const TOTAL_CURRICULUM_DECKS = ORDERED_CURRICULA.reduce(
  (sum, specialty) => sum + deckCountOf(specialty),
  0,
);

function ParcoursPage() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const decks = useAllDecks();
  const progress = useOptimus((s) => s.progress);
  const entitlements = useOptimus((s) => s.entitlements);
  const profile = useOptimus((s) => s.profile);

  const deckItems = useMemo(
    () =>
      buildContentIndex({
        decks,
        entitlements,
        tier: profile.tier,
        includeTools: false,
      }).filter((item) => item.kind === "deck"),
    [decks, entitlements, profile.tier],
  );
  const progressById = useMemo(() => {
    const map = new Map<string, number>();
    for (const deck of decks) {
      const pct = deckProgressPct(deck, progress[deck.id]);
      if (pct > 0) map.set(`deck:${deck.id}`, pct);
    }
    return map;
  }, [decks, progress]);

  if (pathname !== "/parcours" && pathname !== "/parcours/") {
    return <Outlet />;
  }

  const available = decks
    .filter((deck) => hasAccess(deck, entitlements, profile.tier))
    .sort((a, b) => relevance(b) - relevance(a) || a.title.localeCompare(b.title));
  const premium = decks.filter((deck) => !hasAccess(deck, entitlements, profile.tier));
  const started = available
    .filter((deck) => {
      const value = deckProgressPct(deck, progress[deck.id]);
      return value > 0 && value < 100;
    })
    .sort((a, b) => deckProgressPct(b, progress[b.id]) - deckProgressPct(a, progress[a.id]));
  const completed = available.filter((deck) => deckProgressPct(deck, progress[deck.id]) >= 100);
  const current = started[0] ?? available[0];
  const currentProgress = current ? deckProgressPct(current, progress[current.id]) : 0;
  const currentMastery = current ? deckMastery(current, progress[current.id]) : 0;
  const studyLabel =
    (profile.studyLevel && STUDY_LEVEL_LABEL[profile.studyLevel]) ?? yearLabel(profile.studyYear);

  const userLevel = toLevel(profile.studyLevel ?? profile.studyYear);
  const currency = detectPreferredCurrency();

  function relevance(deck: (typeof decks)[number]) {
    const priority = profile.prioritySubjects.some(
      (subject) =>
        deck.subject.toLowerCase().includes(subject.toLowerCase()) ||
        deck.title.toLowerCase().includes(subject.toLowerCase()),
    );
    return (
      (priority ? 3 : 0) + (profile.studyYear > 0 && deck.studyYear === profile.studyYear ? 2 : 0)
    );
  }


function toLevel(studyLevel: unknown): Level {
  if (typeof studyLevel === "string") {
    const raw = studyLevel.toLowerCase();
    if (raw === "intern") return "INTERNE";
    if (raw === "resident") return "RESIDENT";
  }
  const n = typeof studyLevel === "number" ? studyLevel : 3;
  return (["L1", "L2", "L3", "L4", "L5"][Math.max(1, Math.min(5, n)) - 1]) as Level;
}

  return (
    <Shell title="Parcours">
      <Page>
        <ScrollToTopButton />
        <PageHeader
          kicker="Votre apprentissage"
          title="Parcours"
          description={`Apprendre pas à pas, puis réviser et tester votre raisonnement. Une suggestion pour ${studyLabel.toLowerCase()}, puis toutes les spécialités disponibles. Pour explorer tout le catalogue, ouvrez la bibliothèque.`}
          action={
            <Link to="/bibliotheque" className="text-sm text-muted hover:text-fg">
              Bibliothèque →
            </Link>
          }
        />

        <div className="mt-5 grid grid-cols-3 gap-2" aria-label="Résumé des parcours">
          <SummaryChip label="Disponibles" value={available.length} />
          <SummaryChip label="En cours" value={started.length} accent />
          <SummaryChip label="Terminés" value={completed.length} />
        </div>

        {current ? (
          <section className="mt-8">
            <SectionTitle
              kicker={currentProgress > 0 ? "En cours" : "Recommandé pour vous"}
              title={currentProgress > 0 ? "Reprendre où vous étiez" : "Bien commencer"}
            />
            <Link
              to="/parcours/$deckId"
              params={{ deckId: current.id }}
              data-primary-cta="true"
              className="optimus-interactive-card block rounded-[var(--radius-xl)] bg-primary-soft p-5 shadow-[var(--shadow-border)] active:scale-[0.99]"
            >
              <div className="flex items-start gap-4">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-primary text-primary-fg shadow-[var(--shadow-border)]">
                  <DeckIcon name={current.icon} className="size-6" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="block font-display text-2xl font-medium tracking-tight">
                      {current.title}
                    </span>
                    <DeckStatus progress={currentProgress} />
                  </span>
                  <span className="mt-1 block text-sm text-muted">{current.subtitle}</span>
                  <span className="mt-2 block text-[11px] font-medium uppercase tracking-wider text-primary">
                    {yearLabel(current.studyYear)} · {current.questionCount ?? current.questions.length} questions
                  </span>
                </span>
              </div>
              <div className="mt-5 flex items-center justify-between text-xs text-muted">
                <span>Progression {currentProgress}%</span>
                <span>Maîtrise {currentMastery}%</span>
              </div>
              <Progress
                className="mt-2 bg-bg/50"
                value={currentProgress}
                barClassName="optimus-progress-fill"
              />
              <span className="mt-4 flex items-center justify-between rounded-[var(--radius-md)] bg-primary px-4 py-3 text-sm font-medium text-primary-fg">
                {currentProgress > 0 ? "Reprendre ce Deck" : "Commencer ce Deck"}
                <ArrowRight className="size-4" />
              </span>
            </Link>
          </section>
        ) : null}

        <section className="mt-10">
          <SectionTitle
            kicker="Spécialités"
            title="Explorer les Decks"
            action={<span className="text-xs text-muted">{available.length} disponibles</span>}
          />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {deckItems
              .filter((item) => !item.locked && item.id !== `deck:${current?.id ?? ""}`)
              .map((item) => (
                <ContentCard key={item.id} item={item} progress={progressById.get(item.id)} />
              ))}
          </div>
        </section>

        {premium.length > 0 ? (
          <section className="mt-10">
            <SectionTitle kicker="Premium" title="Aller plus loin" />
            <div className="premium-hero overflow-hidden rounded-[var(--radius-xl)] p-5 text-primary-fg shadow-[var(--shadow-md)]">
              <div className="flex items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-bg/20 text-primary-fg shadow-[var(--shadow-border)]">
                  <Layers3 className="size-5" />
                </span>
                <div>
                  <h3 className="font-display text-xl font-medium tracking-tight">
                    Une spécialité, étape par étape
                  </h3>
                  <p className="mt-1 text-sm opacity-80">
                    1 Deck à 3 000 Ar ou les 10 Decks progressifs à 27 000 Ar.
                  </p>
                </div>
              </div>
              <Link
                to="/pro"
                data-secondary-action="true"
                className="mt-4 inline-flex min-h-[44px] items-center gap-1 text-sm font-medium underline underline-offset-4 opacity-90 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Voir les offres Premium
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {premium.map((deck) => (
                <Link
                  key={deck.id}
                  to="/parcours/$deckId"
                  params={{ deckId: deck.id }}
                  className="optimus-interactive-card min-w-0 touch-manipulation flex items-start gap-3 rounded-[var(--radius-xl)] bg-card p-4 shadow-[var(--shadow-border)] active:scale-[0.99]"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-secondary text-muted shadow-[var(--shadow-border)]">
                    <Lock className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="block truncate font-medium">{deck.title}</span>
                      <span className="optimus-status-pill shrink-0 bg-secondary text-muted">Débloquer</span>
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted">
                      {deck.subtitle}
                    </span>
                    <span className="mt-2 block text-[11px] font-medium uppercase tracking-wider text-primary">
                      {formatPrice(PRICES_MGA.deck, currency)} · Aperçu disponible
                    </span>
                  </span>
                  <ArrowRight className="mt-1 size-4 shrink-0 text-subtle" />
                </Link>
              ))}
            </div>
          </section>
        ) : null}
        <section className="mt-10">
          <SectionTitle
            kicker="Parcours structuré"
            title="Explorer par spécialité"
            action={<span className="text-xs text-muted">{TOTAL_CURRICULUM_DECKS} decks</span>}
          />
          <div className="space-y-8">
            {ORDERED_CURRICULA.map((specialty) => (
              <div key={specialty.id}>
                <SectionTitle
                  title={`${specialty.label} — ${deckCountOf(specialty)} deck${
                    deckCountOf(specialty) > 1 ? "s" : ""
                  }`}
                />
                <CurriculumTree
                  specialty={specialty}
                  decks={decks}
                  progress={progress}
                  userLevel={userLevel}
                  hasAccess={(deck) => hasAccess(deck, entitlements, profile.tier)}
                />
              </div>
            ))}
          </div>
        </section>

      </Page>
    </Shell>
  );
}

function SummaryChip({ label, value, accent = false }: { label: string; value: number; accent?: boolean }) {
  return (
    <div
      className={`rounded-[var(--radius-lg)] px-3 py-3 text-center shadow-[var(--shadow-border)] ${
        accent ? "bg-primary-soft" : "bg-card"
      }`}
    >
      <p className={`font-display text-xl font-medium ${accent ? "text-primary" : "text-fg"}`}>
        {value}
      </p>
      <p className="mt-0.5 truncate text-[10px] font-medium uppercase tracking-wider text-muted sm:text-[11px]">
        {label}
      </p>
    </div>
  );
}

function DeckStatus({ progress, compact = false }: { progress: number; compact?: boolean }) {
  const completed = progress >= 100;
  const started = progress > 0 && !completed;
  const label = completed ? "Terminé" : started ? "En cours" : "Nouveau";
  return (
    <span
      className={`optimus-status-pill shrink-0 ${
        completed
          ? "bg-primary-soft text-primary"
          : started
            ? "bg-warn/15 text-warn"
            : "bg-secondary text-muted"
      } ${compact ? "hidden sm:inline-flex" : ""}`}
    >
      {completed ? <CheckCircle2 className="mr-1 size-3" /> : null}
      {label}
    </span>
  );
}

function yearLabel(year: number): string {
  return YEARS.find((item) => item.year === year)?.label ?? "Tous niveaux";
}
