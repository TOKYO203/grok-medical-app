import type { ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  BrainCircuit,
  Check,
  Lock,
  Play,
  RotateCcw,
  ShieldCheck,
  Target,
} from "lucide-react";
import { ContentTrustCard } from "@/components/content-trust";
import { DeckIcon } from "@/components/deck-icon";
import { Page, SectionTitle, Shell } from "@/components/shell";
import { buttonVariants } from "@/components/ui/button-variants";
import { BUILTIN_DECKS, YEARS } from "@/content/catalog";
import { DECK_MEDICAL_REVIEW, REVIEW_STATUS_LABEL } from "@/content/deck-review-status";
import { LESSONS } from "@/core/quiz-engine";
import { deckMastery, deckProgressPct, masteryBand } from "@/core/mastery";
import { PRICES_MGA, formatPrice } from "@/content/pricing";
import { COMPETENCY_LABEL } from "@/core/types";
import { seedBuiltinDecks } from "@/state/builtin-decks";
import { hasAccess, useAllDecks, useOptimus } from "@/state/store";

// G51 — code-splitting : le store ne charge plus le catalogue ; cette route
// sème le cache des decks intégrés (évalué côté serveur comme côté client).
seedBuiltinDecks(BUILTIN_DECKS);

export const Route = createFileRoute("/parcours/$deckId")({ component: DeckPage });

function DeckPage() {
  const { deckId } = Route.useParams();
  const decks = useAllDecks();
  const deck = decks.find((item) => item.id === deckId);
  const progress = useOptimus((state) => state.progress[deckId]);
  const entitlements = useOptimus((state) => state.entitlements);
  const tier = useOptimus((state) => state.profile.tier);

  if (!deck) {
    return (
      <Shell title="Module">
        <Page>
          <p className="text-sm text-muted">Module introuvable.</p>
        </Page>
      </Shell>
    );
  }

  const open = hasAccess(deck, entitlements, tier);
  const progression = deckProgressPct(deck, progress);
  const mastery = deckMastery(deck, progress);
  const completedLessons = progress?.completedLessons ?? [];
  const nextLesson = LESSONS.find((lesson) => !completedLessons.includes(lesson.index));
  const allLessonsDone = nextLesson === undefined;
  const started = progression > 0 || completedLessons.length > 0;
  const learningGoals =
    deck.chapters.length > 0
      ? deck.chapters.map((chapter) => chapter.title)
      : deck.competencies.map((competency) => COMPETENCY_LABEL[competency]);
  const review = DECK_MEDICAL_REVIEW[deck.id];

  return (
    <Shell title={deck.title}>
      <Page>
        <Link
          to="/parcours"
          className="inline-flex min-h-11 items-center gap-2 text-sm text-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Tous les parcours
        </Link>

        <section className="premium-hero relative mt-4 overflow-hidden rounded-[var(--radius-xl)] p-5 text-primary-fg shadow-[var(--shadow-md)] md:p-7">
          <span className="pointer-events-none absolute -right-8 -top-8 opacity-[0.08]" aria-hidden>
            <DeckIcon name={deck.icon} className="size-44" />
          </span>

          <div className="relative flex items-start gap-4">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-[18px] bg-bg/90 text-primary shadow-[var(--shadow-soft)]">
              <DeckIcon name={deck.icon} className="size-7" />
            </span>
            <div className="min-w-0 pt-0.5">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] opacity-70">
                {deck.specialty}
              </p>
              <h1 className="mt-1 font-display text-3xl font-medium tracking-tight md:text-4xl">
                {deck.title}
              </h1>
              <p className="mt-1 text-sm leading-relaxed opacity-75">{deck.subtitle}</p>
            </div>
          </div>

          <div className="relative mt-5 flex flex-wrap gap-2 text-xs">
            <span className="rounded-full border border-current/10 bg-bg/15 px-3 py-1.5">
              {yearLabel(deck.studyYear)}
            </span>
            <span className="rounded-full border border-current/10 bg-bg/15 px-3 py-1.5">
              {deck.questionCount ?? deck.questions.length} questions
            </span>
            <span className="rounded-full border border-current/10 bg-bg/15 px-3 py-1.5">
              {LESSONS.length} étapes
            </span>
          </div>

          {open ? (
            <div className="relative mt-5">
              <div className="grid grid-cols-3 gap-2">
                <DeckMetric
                  icon={<BookOpenCheck className="size-4" />}
                  value={`${progression}%`}
                  label="Parcouru"
                />
                <DeckMetric
                  icon={<BrainCircuit className="size-4" />}
                  value={`${mastery}%`}
                  label={masteryBand(mastery).label}
                />
                <DeckMetric
                  icon={<Target className="size-4" />}
                  value={`${completedLessons.length}/${LESSONS.length}`}
                  label="Étapes"
                />
              </div>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                <Link
                  to="/learn/$deckId"
                  params={{ deckId: deck.id }}
                  search={
                    allLessonsDone
                      ? { lesson: 0, preview: false, mode: "revue" }
                      : { lesson: nextLesson.index, preview: false, mode: "lesson" }
                  }
                  className={buttonVariants({
                    size: "lg",
                    className: `w-full bg-bg text-fg hover:bg-bg/90 ${started ? "" : "sm:col-span-2"}`,
                  })}
                >
                  <Play className="size-4 fill-current" />
                  {allLessonsDone
                    ? "Réviser ce module"
                    : started
                      ? `Reprendre · Étape ${nextLesson.index + 1}`
                      : "Commencer ce module"}
                </Link>
                {started ? (
                  <Link
                    to="/learn/$deckId"
                    params={{ deckId: deck.id }}
                    search={{ lesson: 0, preview: false, mode: "revue" }}
                    className={buttonVariants({ variant: "secondary", size: "lg", className: "w-full" })}
                  >
                    <RotateCcw className="size-4" />
                    Réviser mes erreurs
                  </Link>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="relative mt-5 rounded-[var(--radius-lg)] border border-current/10 bg-bg/15 p-4 backdrop-blur-sm">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Lock className="size-4 text-primary" />
                Contenu Premium
              </div>
              <p className="mt-2 text-sm opacity-75">
                Essaie 3 questions tout de suite, puis débloque le module si cela te convient.
              </p>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                <Link
                  to="/learn/$deckId"
                  params={{ deckId: deck.id }}
                  search={{ lesson: 0, preview: true, mode: "preview" }}
                  data-preview-cta="true"
                  className={buttonVariants({ className: "w-full bg-bg text-fg hover:bg-bg/90" })}
                >
                  Essayer 3 questions
                </Link>
                <Link to="/pro" className={buttonVariants({ variant: "secondary", className: "w-full" })}>
                  Voir les offres · dès {formatPrice(PRICES_MGA.deck, "MGA")}
                </Link>
              </div>
            </div>
          )}
        </section>

        <section className="mt-8">
          <SectionTitle kicker="Programme" title="Ce que vous allez apprendre" />
          <div className="flex flex-wrap gap-2">
            {learningGoals.map((goal) => (
              <span
                key={goal}
                className="inline-flex items-center gap-2 rounded-full bg-secondary px-3 py-2 text-sm"
              >
                <Check className="size-3.5 text-primary" aria-hidden />
                {goal}
              </span>
            ))}
          </div>
        </section>

        <section className="mt-8">
          <SectionTitle kicker={`${LESSONS.length} étapes`} title="Avancer pas à pas" />
          <ol className="relative space-y-3 before:absolute before:bottom-6 before:left-[1.125rem] before:top-6 before:w-px before:bg-border-strong">
            {LESSONS.map((lesson) => {
              const done = completedLessons.includes(lesson.index);
              const isNext = nextLesson?.index === lesson.index;
              const state = !open ? "preview" : done ? "done" : isNext ? "current" : "upcoming";
              const content = (
                <>
                  <span
                    className={`flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-medium ${
                      done
                        ? "bg-primary text-primary-fg"
                        : isNext && open
                          ? "bg-primary-soft text-primary"
                          : "bg-secondary text-muted"
                    }`}
                  >
                    {done ? <Check className="size-4" aria-hidden /> : lesson.index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{lesson.title}</span>
                    <span className="mt-0.5 block text-xs text-muted">{lesson.detail}</span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium uppercase tracking-wider text-subtle">
                    {done ? (
                      <Check className="size-3" aria-hidden />
                    ) : !open ? (
                      <Lock className="size-3" aria-hidden />
                    ) : isNext ? (
                      <Play className="size-3 fill-current" aria-hidden />
                    ) : null}
                    {!open ? "Aperçu" : done ? "Terminée" : isNext ? "En cours" : "À venir"}
                  </span>
                  <ArrowRight className="size-4 shrink-0 text-subtle" aria-hidden />
                </>
              );

              return (
                <li key={lesson.index} data-lesson-state={state}>
                  <Link
                    to="/learn/$deckId"
                    params={{ deckId: deck.id }}
                    search={{
                      lesson: lesson.index,
                      preview: !open,
                      mode: open ? "lesson" : "preview",
                    }}
                    aria-current={isNext && open ? "step" : undefined}
                    aria-label={`${
                      !open
                        ? "Aperçu gratuit de"
                        : done
                          ? "Revoir"
                          : isNext
                            ? "Reprendre"
                            : "Ouvrir"
                    } l’étape ${lesson.title}${done ? " — terminée" : ""}`}
                    className={`relative flex min-h-11 items-center gap-3 rounded-[var(--radius-lg)] p-4 transition-all hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg ${
                      isNext && open
                        ? "bg-primary-soft shadow-[var(--shadow-md)] ring-1 ring-primary/25"
                        : "bg-card shadow-[var(--shadow-border)] hover:bg-secondary"
                    }`}
                  >
                    {content}
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>

        <ContentTrustCard
          sources={deck.sources}
          report={{
            contentType: "deck",
            contentId: deck.id,
            deckId: deck.id,
            deckVersion: deck.version,
            label: `${deck.title} — ${deck.subtitle}`,
          }}
        />
        {review ? (
          <p className="mt-3 flex items-start gap-2 rounded-[var(--radius-md)] bg-secondary/60 px-3 py-2.5 text-xs leading-relaxed text-muted">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
            <span>
              Revue médicale — {REVIEW_STATUS_LABEL[review.status]}
              {review.verifiedAt ? " · dernier point le " + review.verifiedAt : ""}
            </span>
          </p>
        ) : null}
      </Page>
    </Shell>
  );
}

function yearLabel(year: number): string {
  return YEARS.find((item) => item.year === year)?.label ?? "Tous niveaux";
}

function DeckMetric({ icon, value, label }: { icon: ReactNode; value: string; label: string }) {
  return (
    <div className="rounded-[var(--radius-md)] border border-current/10 bg-bg/15 p-3 backdrop-blur-sm">
      <span className="opacity-70">{icon}</span>
      <p className="mt-2 font-display text-xl font-medium leading-none">{value}</p>
      <p className="mt-1 truncate text-xs opacity-65">{label}</p>
    </div>
  );
}
