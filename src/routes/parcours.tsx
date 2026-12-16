import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import {
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Clock3,
  Lock,
  RefreshCw,
  Stethoscope,
  Target,
} from "lucide-react";
import { LearningPath } from "@/components/parcours/learning-path";
import { ParcoursExplorer, type ParcoursExplorerGroup } from "@/components/parcours/parcours-explorer";
import { Page, PageHeader, SectionTitle, Shell } from "@/components/shell";
import { ScrollToTopButton } from "@/components/scroll-to-top";
import { buttonVariants } from "@/components/ui/button-variants";
import { Progress } from "@/components/ui/progress";
import { BUILTIN_DECKS, YEARS, loadCatalog, useCatalog } from "@/content/catalog";
import { listCurricula } from "@/content/curriculum";
import { LESSONS } from "@/core/quiz-engine";
import { isDue } from "@/core/spaced-repetition";
import { LEVEL_LABEL, type CurriculumSpecialty, type Level } from "@/core/curriculum";
import { STUDY_LEVEL_LABEL, type Deck } from "@/core/types";
import { caseAccessible } from "@/lib/library/content-index";
import { dailyQuestionQuota, isTrialActive } from "@/lib/daily-quota";
import {
  buildParcoursPlans,
  pickStarterPlan,
  pickSuccessorPlan,
  type ParcoursPlan,
  type ParcoursStep,
} from "@/lib/parcours/plan";
import {
  buildSessionGoals,
  parsePersonalObjectives,
  serializePersonalObjectives,
  SESSION_GOALS_STORAGE_KEY,
  togglePersonalObjective,
  type AccessibleCase,
  type SessionGoal,
  type SessionGoalId,
} from "@/lib/parcours/session-goals";
import { todayKey } from "@/lib/utils";
import { useI18n } from "@/i18n";
import { seedBuiltinDecks } from "@/state/builtin-decks";
import { hasAccess, hasEntitlement, useAllDecks, useOptimus } from "@/state/store";

// G51 — code-splitting : le store ne charge plus le catalogue ; cette route
// sème le cache des decks intégrés (évalué côté serveur comme côté client).
seedBuiltinDecks(BUILTIN_DECKS);

export const Route = createFileRoute("/parcours")({ component: ParcoursPage });

/** Spécialités mises en tête de l'exploration, dans cet ordre. */
const SPECIALTY_PRIORITY = ["cardio", "fondamentaux"];

const ORDERED_CURRICULA: CurriculumSpecialty[] = [...listCurricula()].sort((a, b) => {
  const ai = SPECIALTY_PRIORITY.indexOf(a.id);
  const bi = SPECIALTY_PRIORITY.indexOf(b.id);
  if (ai !== -1 || bi !== -1) {
    if (ai === -1) return 1;
    if (bi === -1) return -1;
    return ai - bi;
  }
  return a.label.localeCompare(b.label);
});

const CURRICULUM_ORDER = new Map(ORDERED_CURRICULA.map((specialty, index) => [specialty.id, index]));

function toLevel(studyLevel: unknown): Level {
  if (typeof studyLevel === "string") {
    const raw = studyLevel.toLowerCase();
    if (raw === "intern") return "INTERNE";
    if (raw === "resident") return "RESIDENT";
  }
  const n = typeof studyLevel === "number" ? studyLevel : 3;
  return (["L1", "L2", "L3", "L4", "L5"][Math.max(1, Math.min(5, n)) - 1] ?? "L3") as Level;
}

function yearLabel(year: number): string | undefined {
  return YEARS.find((item) => item.year === year)?.label;
}

function currentLessonSearch(
  locked: boolean,
  allLessonsDone: boolean,
  nextLessonIndex: number,
) {
  if (locked) return { lesson: 0, preview: true, mode: "preview" as const };
  if (allLessonsDone) return { lesson: 0, preview: false, mode: "revue" as const };
  return { lesson: nextLessonIndex, preview: false, mode: "lesson" as const };
}

function ParcoursPage() {
  const { t } = useI18n();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const decks = useAllDecks();
  const catalog = useCatalog();
  const progress = useOptimus((s) => s.progress);
  const entitlements = useOptimus((s) => s.entitlements);
  const profile = useOptimus((s) => s.profile);
  const casesCompleted = useOptimus((s) => s.casesCompleted);
  const daily = useOptimus((s) => s.daily);
  const premiumTrial = useOptimus((s) => s.premiumTrial);

  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const today = todayKey();
  // D1 — même quota que QuizPlayer : « Réviser maintenant » ne doit pas ouvrir
  // une session que le lecteur remplacera par son panneau quota.
  const quota = dailyQuestionQuota({
    daily,
    todayKey: today,
    isPremium:
      hasEntitlement("OPTIMUS_PRO", entitlements) || isTrialActive(premiumTrial, Date.now()),
  });
  const [personalGoals, setPersonalGoals] = useState<SessionGoalId[]>([]);
  /*
   * Le catalogue peut être déjà chargé quand React hydrate (fetch très rapide
   * en production). Le HTML serveur, lui, montre le squelette. On force donc le
   * premier rendu client sur le même squelette, puis on affiche les données
   * après montage — sinon React #418 (hydration mismatch).
   */
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    try {
      setPersonalGoals(parsePersonalObjectives(window.localStorage.getItem(SESSION_GOALS_STORAGE_KEY), today));
    } catch {
      setPersonalGoals([]);
    }
  }, [today]);

  const userLevel = toLevel(profile.studyLevel ?? profile.studyYear);
  const studyLabel =
    (profile.studyLevel && STUDY_LEVEL_LABEL[profile.studyLevel]) ??
    yearLabel(profile.studyYear) ??
    t("parcours.allLevels");

  const plans = useMemo(() => {
    /*
     * Tant que le catalogue n'est pas arrivé, `decks` est vide. Construire des
     * parcours maintenant afficherait toutes les étapes comme « bientôt
     * disponibles » — un mensonge de chargement. On attend les vrais Decks.
     */
    if (!mounted || decks.length === 0) return [];
    const isAccessible = (deck: Deck) => hasAccess(deck, entitlements, profile.tier);
    return buildParcoursPlans({
      curricula: ORDERED_CURRICULA,
      decks,
      progress,
      profile,
      userLevel,
      isAccessible,
    });
  }, [mounted, decks, progress, profile, entitlements, userLevel]);

  const recommendedPlan = plans[0] ?? null;
  const selectedPlan =
    plans.find((plan) => plan.id === selectedPlanId) ?? recommendedPlan ?? null;

  const current: ParcoursStep | null = selectedPlan?.nextStep ?? null;
  const currentDeck = current ? decks.find((deck) => deck.id === current.deckId) : undefined;
  const currentProgress = current ? progress[current.deckId] : undefined;
  const completedLessons = currentProgress?.completedLessons ?? [];
  const nextLesson = LESSONS.find((lesson) => !completedLessons.includes(lesson.index));
  const allLessonsDone = nextLesson === undefined;
  const isLocked = current?.state === "locked";

  /*
   * Quand le parcours recommandé est entièrement verrouillé, on met en avant un
   * parcours réellement accessible. Sans cela, un nouvel étudiant n'a aucune
   * action concrète : le bouton principal doit toujours pouvoir commencer
   * quelque chose.
   */
  const starterPlan = isLocked ? pickStarterPlan(plans, selectedPlan?.id ?? null) : null;
  const starterCurrent = starterPlan?.nextStep ?? null;
  const starterProgress = starterCurrent ? progress[starterCurrent.deckId] : undefined;
  const starterCompleted = starterProgress?.completedLessons ?? [];
  const starterNextLesson = LESSONS.find(
    (lesson) => !starterCompleted.includes(lesson.index),
  );
  const starterAllDone = starterNextLesson === undefined;
  const starterSearch = currentLessonSearch(
    false,
    starterAllDone,
    starterNextLesson?.index ?? 0,
  );

  /*
   * Fin de parcours : proposer la suite la plus proche, pas un retour sec au
   * catalogue. On privilégie un parcours accessible non terminé.
   */
  const successorPlan = selectedPlan?.isComplete
    ? pickSuccessorPlan(plans, selectedPlan.id)
    : null;
  const successorCurrent = successorPlan?.nextStep ?? null;
  const successorProgress = successorCurrent ? progress[successorCurrent.deckId] : undefined;
  const successorCompleted = successorProgress?.completedLessons ?? [];
  const successorNextLesson = LESSONS.find(
    (lesson) => !successorCompleted.includes(lesson.index),
  );
  const successorSearch = currentLessonSearch(
    false,
    successorNextLesson === undefined,
    successorNextLesson?.index ?? 0,
  );

  const activePlan = starterPlan ?? selectedPlan;
  const activeCurrent = activePlan?.nextStep ?? null;
  const activeProgress = activeCurrent ? progress[activeCurrent.deckId] : undefined;
  const activeCompleted = activeProgress?.completedLessons ?? [];
  const activeNextLesson = LESSONS.find((lesson) => !activeCompleted.includes(lesson.index));
  const activeSearch = currentLessonSearch(
    activeCurrent ? activeCurrent.state === "locked" : false,
    activeNextLesson === undefined,
    activeNextLesson?.index ?? 0,
  );

  const catalogError = mounted ? catalog.error : null;
  const catalogLoading = !mounted || (decks.length === 0 && !catalogError);

  const dueCount = useMemo(() => {
    let count = 0;
    for (const deck of decks) {
      if (!hasAccess(deck, entitlements, profile.tier)) continue;
      const seen = progress[deck.id]?.seen ?? {};
      for (const question of deck.questions) {
        if (isDue(seen[question.id])) count += 1;
      }
    }
    return count;
  }, [decks, progress, entitlements, profile.tier]);

  const accessibleCase: AccessibleCase | null = useMemo(() => {
    const cases = catalog.cases.filter(
      (clinical) => caseAccessible(clinical, entitlements) && !casesCompleted.includes(clinical.id),
    );
    const preferred = selectedPlan
      ? cases.find((clinical) => {
          const specialty = clinical.specialty.toLowerCase();
          const mainSpecialty = selectedPlan.specialtyLabel.split(" ")[0]?.toLowerCase() ?? "";
          return (
            (mainSpecialty.length > 2 && specialty.includes(mainSpecialty)) ||
            clinical.related?.deckIds?.some((deckId) =>
              selectedPlan.steps.some((step) => step.deckId === deckId),
            )
          );
        })
      : undefined;
    const chosen = preferred ?? cases[0];
    return chosen ? { id: chosen.id, title: chosen.title } : null;
  }, [catalog.cases, entitlements, selectedPlan, casesCompleted]);

  const goals = useMemo(
    () => buildSessionGoals({ plan: activePlan, dueCount, accessibleCase }),
    [activePlan, dueCount, accessibleCase],
  );

  const explorerGroups = useMemo(() => {
    const groups = new Map<string, ParcoursExplorerGroup>();
    for (const plan of plans) {
      const group = groups.get(plan.specialtyId) ?? {
        specialtyId: plan.specialtyId,
        specialtyLabel: plan.specialtyLabel,
        specialtyIcon: plan.specialtyIcon,
        plans: [],
      };
      group.plans.push(plan);
      groups.set(plan.specialtyId, group);
    }
    return [...groups.values()].sort(
      (a, b) =>
        (CURRICULUM_ORDER.get(a.specialtyId) ?? 99) -
          (CURRICULUM_ORDER.get(b.specialtyId) ?? 99) ||
        a.specialtyLabel.localeCompare(b.specialtyLabel, "fr"),
    );
  }, [plans]);

  function toggleGoal(id: SessionGoalId) {
    setPersonalGoals((previous) => {
      const next = togglePersonalObjective(previous, id);
      try {
        window.localStorage.setItem(
          SESSION_GOALS_STORAGE_KEY,
          serializePersonalObjectives(next, today),
        );
      } catch {
        /* stockage indisponible : le choix reste actif pour la session */
      }
      return next;
    });
  }

  if (pathname !== "/parcours" && pathname !== "/parcours/") {
    return <Outlet />;
  }

  const positionMessage = !selectedPlan
    ? t("parcours.position.loading")
    : selectedPlan.isComplete
      ? t("parcours.position.complete")
      : selectedPlan.hasProgress
        ? t("parcours.position.inProgress", { step: selectedPlan.currentIndex + 1 })
        : isLocked && starterPlan
          ? t("parcours.position.premiumStarter")
          : isLocked
            ? t("parcours.position.premium")
            : t("parcours.position.start");

  const primaryLabel = !selectedPlan
    ? t("parcours.cta.exploreLibrary")
    : selectedPlan.isComplete
      ? successorPlan
        ? t("parcours.cta.continue")
        : t("parcours.cta.exploreLibrary")
      : !current
        ? t("parcours.cta.explorePaths")
        : isLocked
          ? t("parcours.cta.try3")
          : allLessonsDone
            ? t("parcours.cta.review")
            : current.progress > 0 || completedLessons.length > 0
              ? t("parcours.cta.resume")
              : t("parcours.cta.start");

  const starterLabel = starterAllDone
    ? t("parcours.cta.review")
    : starterPlan?.hasProgress || (starterCurrent?.progress ?? 0) > 0
      ? t("parcours.cta.resume")
      : t("parcours.cta.start");

  const search = currentLessonSearch(isLocked, allLessonsDone, nextLesson?.index ?? 0);

  const heroCta =
    current && currentDeck ? (
      <Link
        to="/learn/$deckId"
        params={{ deckId: current.deckId }}
        search={search}
        data-primary-cta={starterPlan ? undefined : "true"}
        data-secondary-action={starterPlan ? "true" : undefined}
        className={buttonVariants({
          variant: starterPlan ? "secondary" : "default",
          size: "lg",
          className: "w-full sm:w-auto",
        })}
      >
        {primaryLabel}
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    ) : successorPlan && successorCurrent ? (
      <Link
        to="/learn/$deckId"
        params={{ deckId: successorCurrent.deckId }}
        search={successorSearch}
        data-primary-cta="true"
        className={buttonVariants({ size: "lg", className: "w-full sm:w-auto" })}
      >
        {primaryLabel}
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    ) : (
      <Link
        to="/bibliotheque"
        data-primary-cta="true"
        className={buttonVariants({ size: "lg", className: "w-full sm:w-auto" })}
      >
        {primaryLabel}
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    );

  const currentAction =
    current && selectedPlan ? (
      <Link
        to="/learn/$deckId"
        params={{ deckId: current.deckId }}
        search={search}
        data-current-step-cta="true"
        className={buttonVariants({ variant: "secondary", size: "sm", className: "w-full sm:w-auto" })}
      >
        {isLocked
          ? t("parcours.cta.try3")
          : allLessonsDone
            ? t("parcours.cta.reviewStep")
            : current.progress > 0 || completedLessons.length > 0
              ? t("parcours.cta.resumeStep")
              : t("parcours.cta.startStep")}
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    ) : null;

  function showSelectedOnTop() {
    const target = document.getElementById("parcours-top");
    if (!target) return;
    const reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  }

  return (
    <Shell title={t("parcours.title")}>
      <Page>
        <ScrollToTopButton />
        {!mounted ? (
          <ParcoursSkeleton />
        ) : (
          <>
        <div id="parcours-top" className="scroll-mt-20">
          <PageHeader
            kicker={t("parcours.kicker")}
            title={t("parcours.title")}
            description={t("parcours.description")}
            action={
              <Link
                to="/bibliotheque"
                className="inline-flex min-h-11 items-center text-sm text-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
              >
                {t("parcours.libraryLink")}
              </Link>
            }
          />
        </div>

        {mounted ? (
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted">
            <span className="inline-flex min-h-8 items-center rounded-full bg-card px-3 py-1 font-medium text-fg shadow-[var(--shadow-border)]">
              {t("parcours.levelChip", { level: studyLabel })}
            </span>
            {profile.prioritySubjects.length > 0 ? (
              <span className="min-w-0">
                {t("parcours.priority")}{" "}
                <span className="font-medium text-fg">{profile.prioritySubjects.join(", ")}</span>
              </span>
            ) : null}
            <Link
              to="/profil"
              className="inline-flex min-h-11 shrink-0 items-center font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
            >
              <span className="sm:hidden">{t("parcours.profileShort")}</span>
              <span className="hidden sm:inline">{t("parcours.editProfile")}</span>
            </Link>
          </div>
        ) : (
          <div
            className="mt-4 h-8 w-56 max-w-full rounded-full bg-secondary/60 motion-safe:animate-pulse motion-reduce:animate-none"
            aria-hidden="true"
          />
        )}

        {selectedPlanId && recommendedPlan && selectedPlan?.id !== recommendedPlan.id ? (
          <div
            data-selected-plan-notice="true"
            className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] bg-primary-soft/70 px-3 py-2 text-xs"
          >
            <span className="min-w-0">
              {t("parcours.displayedPrefix")}{" "}
              <strong className="font-semibold">{selectedPlan?.label}</strong>
            </span>
            <button
              type="button"
              onClick={() => setSelectedPlanId(null)}
              className="inline-flex min-h-11 shrink-0 items-center font-semibold text-primary underline underline-offset-4 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t("parcours.backToRecommended")}
            </button>
          </div>
        ) : null}

        <div className="mt-5 flex flex-col gap-4">
        {selectedPlan ? (
          <section
            className="order-last overflow-hidden rounded-[var(--radius-xl)] bg-card shadow-[var(--shadow-md)] md:order-none"
            data-recommended-plan={selectedPlan.id}
            aria-labelledby="parcours-recommande-titre"
          >
            <div className="border-b border-border bg-primary-soft/60 p-4 md:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="optimus-kicker text-xs font-medium uppercase tracking-[0.16em]">
                    {t("parcours.recommendedKicker")}
                  </p>
                  <h2
                    id="parcours-recommande-titre"
                    className="mt-1 font-display text-xl font-medium tracking-tight sm:text-2xl md:text-3xl"
                  >
                    {selectedPlan.label}
                  </h2>
                  <p className="mt-1 text-sm text-muted">
                    {t("parcours.stepsSummary", {
                      specialty: selectedPlan.specialtyLabel,
                      count: selectedPlan.steps.length,
                      done: selectedPlan.doneCount,
                    })}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-card px-3 py-1.5 text-xs font-semibold text-fg shadow-[var(--shadow-border)]">
                  {selectedPlan.positionLabel}
                </span>
              </div>
              <div className="mt-4 flex items-center gap-3">
                <Progress
                  className="h-1.5 flex-1 bg-bg/60"
                  value={selectedPlan.progressPct}
                  barClassName="optimus-progress-fill"
                  ariaLabel={t("parcours.progressAria", { label: selectedPlan.label })}
                />
                <span className="font-mono text-xs tabular-nums text-muted">
                  {selectedPlan.doneCount}/{selectedPlan.steps.length}
                </span>
              </div>
            </div>

            <div className="p-4 md:p-6">
              <p className="text-sm font-medium text-fg" data-position-message>
                {positionMessage}
              </p>

              {/*
               * Mobile : action AVANT le détail de la prochaine étape. Sur 320 px,
               * le bloc d'information repoussait le CTA sous la barre de
               * navigation fixe ; l'action principale doit rester dans le
               * premier écran.
               */}
              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                {heroCta}
                {current ? (
                  <Link
                    to="/parcours/$deckId"
                    params={{ deckId: current.deckId }}
                    className="inline-flex min-h-11 items-center text-sm font-medium text-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {t("parcours.viewStepDetail")}
                    <ArrowRight className="ml-1 size-4" aria-hidden />
                  </Link>
                ) : null}
              </div>

              {selectedPlan.reasons.length > 0 ? (
                <p
                  className="mt-2 text-xs leading-relaxed text-muted"
                  data-recommendation-reasons
                >
                  <span className="font-semibold text-fg">{t("parcours.whyPath")}</span>{" "}
                  {selectedPlan.reasons.join(" · ")}.
                </p>
              ) : null}

              {current ? (
                <div className="mt-3 rounded-[var(--radius-lg)] bg-bg/70 p-3.5 shadow-[var(--shadow-border)]">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-subtle">
                    {t("parcours.nextStep")}
                  </p>
                  <p className="mt-1 font-medium leading-snug text-fg">
                    {current.label} — {current.title}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
                    {current.level ? <span>{LEVEL_LABEL[current.level]}</span> : null}
                    {current.questionCount > 0 ? (
                      <span className="inline-flex items-center gap-1">
                        <Clock3 className="size-3" aria-hidden />
                        {t("parcours.durationQuestions", {
                          minutes: current.minutes,
                          questions: current.questionCount,
                        })}
                      </span>
                    ) : null}
                    <span>
                      {isLocked
                        ? t("parcours.premiumPreview")
                        : current.progress > 0
                          ? t("parcours.progressPct", { pct: current.progress })
                          : t("parcours.notStarted")}
                    </span>
                  </p>
                </div>
              ) : (
                <div className="mt-3 rounded-[var(--radius-lg)] bg-success/10 p-3.5 text-sm text-success shadow-[var(--shadow-border)]">
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
                    <span>{t("parcours.allStepsDone")}</span>
                  </div>
                  {successorPlan && successorCurrent ? (
                    <div className="mt-3 rounded-[var(--radius-md)] bg-bg/70 p-3 text-fg">
                      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-subtle">
                        {t("parcours.recommendedNext")}
                      </p>
                      <p className="mt-1 text-sm font-medium">
                        {successorPlan.label} · {successorCurrent.label} — {successorCurrent.title}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        {t("parcours.specialtyMinutes", {
                          specialty: successorPlan.specialtyLabel,
                          minutes: successorCurrent.minutes,
                        })}
                      </p>
                    </div>
                  ) : null}
                </div>
              )}

              {isLocked ? (
                <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-muted">
                  <Lock className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
                  <span>{t("parcours.premiumLockBody")}</span>
                </p>
              ) : null}
            </div>
          </section>
        ) : catalogError ? (
          <section
            className="order-last rounded-[var(--radius-xl)] bg-card p-5 shadow-[var(--shadow-border)] md:order-none"
            data-catalog-state="error"
          >
            <h2 className="font-display text-xl font-medium">{t("parcours.loadErrorTitle")}</h2>
            <p className="mt-1 text-sm text-muted">{t("parcours.loadErrorBody")}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void loadCatalog()}
                className={buttonVariants({ size: "sm" })}
              >
                <RefreshCw className="size-4" aria-hidden />
                {t("parcours.retry")}
              </button>
              <Link
                to="/bibliotheque"
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                {t("parcours.openLibrary")}
              </Link>
            </div>
          </section>
        ) : (
          <section
            className="order-last rounded-[var(--radius-xl)] bg-card p-5 shadow-[var(--shadow-border)] md:order-none"
            data-catalog-state="loading"
            aria-busy={catalogLoading}
          >
            <div className="motion-safe:animate-pulse motion-reduce:animate-none">
              <div className="h-3 w-24 rounded-full bg-secondary" />
              <div className="mt-3 h-7 w-2/3 rounded-[var(--radius-sm)] bg-secondary" />
              <div className="mt-2 h-3 w-1/2 rounded-full bg-secondary" />
              <div className="mt-5 h-11 w-full rounded-[var(--radius-md)] bg-secondary sm:w-48" />
            </div>
            <p className="sr-only" role="status">
              {t("parcours.loadingPaths")}
            </p>
          </section>
        )}

        {starterPlan && starterCurrent ? (
          <section
            className="order-first rounded-[var(--radius-xl)] bg-card p-4 shadow-[var(--shadow-md)] md:order-none md:p-5"
            data-free-starter={starterPlan.id}
            aria-labelledby="parcours-gratuit-titre"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="optimus-kicker text-xs font-medium uppercase tracking-[0.16em]">
                  {t("parcours.startFree")}
                </p>
                <h2
                  id="parcours-gratuit-titre"
                  className="mt-1 font-display text-xl font-medium tracking-tight md:text-2xl"
                >
                  {starterPlan.label}
                </h2>
                <p className="mt-1 text-sm text-muted">
                  {t("parcours.freeStepsSummary", {
                    specialty: starterPlan.specialtyLabel,
                    count: starterPlan.accessibleCount,
                  })}
                </p>
              </div>
              <span className="rounded-full bg-success/15 px-3 py-1 text-xs font-semibold text-success">
                {t("parcours.freeBadge")}
              </span>
            </div>

            <div className="mt-3 rounded-[var(--radius-lg)] bg-bg/70 p-3.5 shadow-[var(--shadow-border)]">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-subtle">
                {t("parcours.firstStep")}
              </p>
              <p className="mt-1 font-medium leading-snug">
                {starterCurrent.label} — {starterCurrent.title}
              </p>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                {starterCurrent.questionCount > 0 ? (
                  <span className="inline-flex items-center gap-1">
                    <Clock3 className="size-3" aria-hidden />
                    {t("parcours.durationQuestions", {
                      minutes: starterCurrent.minutes,
                      questions: starterCurrent.questionCount,
                    })}
                  </span>
                ) : null}
                <span>
                  {starterCurrent.progress > 0
                    ? t("parcours.progressPct", { pct: starterCurrent.progress })
                    : t("parcours.notStarted")}
                </span>
              </p>
            </div>

            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <Link
                to="/learn/$deckId"
                params={{ deckId: starterCurrent.deckId }}
                search={starterSearch}
                data-primary-cta="true"
                className={buttonVariants({ size: "lg", className: "w-full sm:w-auto" })}
              >
                {starterLabel}
                <ArrowRight className="size-4" aria-hidden />
              </Link>
              <Link
                to="/parcours/$deckId"
                params={{ deckId: starterCurrent.deckId }}
                className="inline-flex min-h-11 items-center text-sm font-medium text-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t("parcours.viewDetail")}
                <ArrowRight className="ml-1 size-4" aria-hidden />
              </Link>
            </div>
          </section>
        ) : null}
        </div>

        {selectedPlan ? (
          <section className="mt-10">
            <SectionTitle
              kicker={t("parcours.routeKicker")}
              title={t("parcours.stepsTitle")}
              action={
                <span className="text-xs text-muted">
                  {t("parcours.stepsDone", {
                    done: selectedPlan.doneCount,
                    total: selectedPlan.steps.length,
                  })}
                </span>
              }
            />
            <LearningPath plan={selectedPlan} currentAction={currentAction} />
          </section>
        ) : null}

        <section className="mt-10">
          <SectionTitle
            kicker={t("parcours.todayKicker")}
            title={t("parcours.goalTitle")}
            action={<span className="text-xs text-muted">{goals.length}/3</span>}
          />
          <p className="mb-3 text-sm leading-relaxed text-muted">{t("parcours.goalIntro")}</p>
          {goals.length > 0 ? (
            <ul className="space-y-2">
              {goals.map((goal) => (
                <SessionGoalRow
                  key={goal.id}
                  goal={goal}
                  checked={personalGoals.includes(goal.id)}
                  onToggle={() => toggleGoal(goal.id)}
                  plan={activePlan}
                  current={activeCurrent}
                  accessibleCase={accessibleCase}
                  search={activeSearch}
                  reviewBlocked={quota.blocked}
                />
              ))}
            </ul>
          ) : (
            <p className="rounded-[var(--radius-lg)] bg-card p-4 text-sm text-muted shadow-[var(--shadow-border)]">
              {t("parcours.noGoals")}
            </p>
          )}
        </section>

        <section className="mt-12">
          <SectionTitle
            kicker={t("parcours.alwaysAvailableKicker")}
            title={t("parcours.exploreTitle")}
            action={
              <Link
                to="/bibliotheque"
                className="inline-flex min-h-11 items-center text-sm text-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
              >
                {t("parcours.fullLibraryLink")}
              </Link>
            }
          />
          <p className="mb-4 text-sm leading-relaxed text-muted">{t("parcours.exploreHint")}</p>
          {selectedPlanId ? (
            <button
              type="button"
              onClick={showSelectedOnTop}
              className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ArrowUp className="size-4" aria-hidden />
              {t("parcours.showSelectedTop")}
            </button>
          ) : null}
          <ParcoursExplorer
            groups={explorerGroups}
            selectedPlanId={selectedPlan?.id ?? null}
            onSelect={setSelectedPlanId}
          />
          <p role="status" className="sr-only">
            {selectedPlan ? t("parcours.displayedStatus", { label: selectedPlan.label }) : ""}
          </p>
        </section>
          </>
        )}
      </Page>
    </Shell>
  );
}

/**
 * Squelette de premier rendu — identique côté serveur et côté client tant que
 * React n'a pas monté la page. C'est ce qui empêche le catalogue, pourtant
 * parfois déjà chargé, de provoquer un mismatch d'hydratation.
 */
function ParcoursSkeleton() {
  const { t } = useI18n();
  return (
    <div
      data-catalog-state="loading"
      aria-busy="true"
      className="motion-safe:animate-pulse motion-reduce:animate-none"
    >
      <div className="h-3 w-28 rounded-full bg-secondary/60" />
      <div className="mt-2 h-9 w-44 max-w-full rounded-[var(--radius-sm)] bg-secondary/60" />
      <div className="mt-3 h-4 w-full max-w-xl rounded-full bg-secondary/60" />
      <div className="mt-4 h-8 w-64 max-w-full rounded-full bg-secondary/60" />
      <div className="mt-5 rounded-[var(--radius-xl)] bg-card p-4 shadow-[var(--shadow-border)]">
        <div className="h-3 w-32 rounded-full bg-secondary/60" />
        <div className="mt-3 h-7 w-2/3 rounded-[var(--radius-sm)] bg-secondary/60" />
        <div className="mt-2 h-3 w-1/2 rounded-full bg-secondary/60" />
        <div className="mt-5 h-11 w-full rounded-[var(--radius-md)] bg-secondary/60 sm:w-48" />
      </div>
      <p className="sr-only" role="status">
        {t("parcours.loadingPaths")}
      </p>
    </div>
  );
}

function SessionGoalRow({
  goal,
  checked,
  onToggle,
  plan,
  current,
  accessibleCase,
  search,
  reviewBlocked,
}: {
  goal: SessionGoal;
  checked: boolean;
  onToggle: () => void;
  plan: ParcoursPlan | null;
  current: ParcoursStep | null;
  accessibleCase: AccessibleCase | null;
  search: ReturnType<typeof currentLessonSearch>;
  /** D1 — quota gratuit épuisé : pas de lien vers une revue impossible. */
  reviewBlocked: boolean;
}) {
  const { t } = useI18n();
  const Icon = goal.id === "current-step" ? Target : goal.id === "review" ? RefreshCw : Stethoscope;

  return (
    <li
      className="rounded-[var(--radius-lg)] bg-card p-4 shadow-[var(--shadow-border)]"
      data-session-goal={goal.id}
    >
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
          <Icon className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium leading-snug">{goal.title}</p>
          <p className="mt-0.5 text-xs leading-relaxed text-muted">{goal.detail}</p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pl-12">
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-xs text-muted">
          <input
            type="checkbox"
            checked={checked}
            onChange={onToggle}
            data-session-goal-checkbox={goal.id}
            className="size-4 accent-[var(--color-primary)]"
          />
          {t("parcours.goalChoose")}
          {checked ? (
            <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary">
              {t("parcours.goalToday")}
            </span>
          ) : null}
        </label>
        {goal.id === "current-step" && plan && current ? (
          <Link
            to="/learn/$deckId"
            params={{ deckId: current.deckId }}
            search={search}
            className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t("parcours.openStep")}
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        ) : goal.id === "review" ? (
          reviewBlocked ? (
            <span
              data-review-quota-reached="true"
              className="inline-flex min-h-11 items-center text-xs text-muted"
            >
              {t("parcours.reviewQuotaReached")}
            </span>
          ) : (
            <Link
              to="/revue"
              search={{ mode: "revue" }}
              className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t("parcours.reviewNow")}
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          )
        ) : goal.id === "case" && accessibleCase ? (
          <Link
            to="/cas/$caseId"
            params={{ caseId: accessibleCase.id }}
            className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t("parcours.openCase")}
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        ) : null}
      </div>
    </li>
  );
}
