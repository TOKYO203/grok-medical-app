import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2, Lock, RefreshCw, Stethoscope, Target } from "lucide-react";
import { LearningPath } from "@/components/parcours/learning-path";
import { ParcoursExplorer, type ParcoursExplorerGroup } from "@/components/parcours/parcours-explorer";
import { Page, PageHeader, SectionTitle, Shell } from "@/components/shell";
import { ScrollToTopButton } from "@/components/scroll-to-top";
import { buttonVariants } from "@/components/ui/button-variants";
import { Progress } from "@/components/ui/progress";
import { BUILTIN_DECKS, YEARS } from "@/content/catalog";
import { listCurricula } from "@/content/curriculum";
import { LESSONS } from "@/core/quiz-engine";
import { isDue } from "@/core/spaced-repetition";
import { LEVEL_LABEL, type CurriculumSpecialty, type Level } from "@/core/curriculum";
import { STUDY_LEVEL_LABEL, type Deck } from "@/core/types";
import { buildContentIndex } from "@/lib/library/content-index";
import {
  buildParcoursPlans,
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
import { seedBuiltinDecks } from "@/state/builtin-decks";
import { hasAccess, useAllDecks, useOptimus } from "@/state/store";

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

function yearLabel(year: number): string {
  return YEARS.find((item) => item.year === year)?.label ?? "Tous niveaux";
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
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const decks = useAllDecks();
  const progress = useOptimus((s) => s.progress);
  const entitlements = useOptimus((s) => s.entitlements);
  const profile = useOptimus((s) => s.profile);
  const casesCompleted = useOptimus((s) => s.casesCompleted);

  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const today = todayKey();
  const [personalGoals, setPersonalGoals] = useState<SessionGoalId[]>([]);

  useEffect(() => {
    try {
      setPersonalGoals(parsePersonalObjectives(window.localStorage.getItem(SESSION_GOALS_STORAGE_KEY), today));
    } catch {
      setPersonalGoals([]);
    }
  }, [today]);

  const userLevel = toLevel(profile.studyLevel ?? profile.studyYear);
  const studyLabel =
    (profile.studyLevel && STUDY_LEVEL_LABEL[profile.studyLevel]) ?? yearLabel(profile.studyYear);

  const plans = useMemo(() => {
    /*
     * Tant que le catalogue n'est pas arrivé, `decks` est vide. Construire des
     * parcours maintenant afficherait toutes les étapes comme « bientôt
     * disponibles » — un mensonge de chargement. On attend les vrais Decks.
     */
    if (decks.length === 0) return [];
    const isAccessible = (deck: Deck) => hasAccess(deck, entitlements, profile.tier);
    return buildParcoursPlans({
      curricula: ORDERED_CURRICULA,
      decks,
      progress,
      profile,
      userLevel,
      isAccessible,
    });
  }, [decks, progress, profile, entitlements, userLevel]);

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
    const cases = buildContentIndex({
      decks,
      entitlements,
      tier: profile.tier,
      includeTools: false,
    }).filter((item) => item.kind === "case" && !item.locked);
    const next = cases.find((item) => !casesCompleted.includes(item.id.slice("case:".length)));
    const chosen = next ?? cases[0];
    return chosen
      ? { id: chosen.id.slice("case:".length), title: chosen.title }
      : null;
  }, [decks, entitlements, profile.tier, casesCompleted]);

  const goals = useMemo(
    () => buildSessionGoals({ plan: selectedPlan, dueCount, accessibleCase }),
    [selectedPlan, dueCount, accessibleCase],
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
    ? "Le catalogue est en cours de chargement."
    : selectedPlan.isComplete
      ? "Parcours terminé — toutes les étapes sont validées. Choisis la suite ci-dessous."
      : selectedPlan.hasProgress
        ? `Tu en es à l'étape ${selectedPlan.currentIndex + 1} — reprends ici.`
        : "Commence par cette étape.";

  const primaryLabel = !selectedPlan
    ? "Explorer la bibliothèque"
    : selectedPlan.isComplete
      ? "Explorer la suite"
      : !current
        ? "Explorer les parcours"
        : isLocked
          ? "Commencer l'aperçu"
          : allLessonsDone
            ? "Réviser"
            : current.progress > 0 || completedLessons.length > 0
              ? "Reprendre"
              : "Commencer";

  const search = currentLessonSearch(isLocked, allLessonsDone, nextLesson?.index ?? 0);

  const currentAction =
    current && selectedPlan ? (
      isLocked ? (
        <Link
          to="/parcours/$deckId"
          params={{ deckId: current.deckId }}
          data-current-step-cta="true"
          className={buttonVariants({ variant: "secondary", size: "sm", className: "w-full sm:w-auto" })}
        >
          Voir l'aperçu de l'étape
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      ) : (
        <Link
          to="/learn/$deckId"
          params={{ deckId: current.deckId }}
          search={search}
          data-current-step-cta="true"
          className={buttonVariants({ variant: "secondary", size: "sm", className: "w-full sm:w-auto" })}
        >
          {allLessonsDone
            ? "Réviser cette étape"
            : current.progress > 0 || completedLessons.length > 0
              ? "Reprendre cette étape"
              : "Commencer cette étape"}
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      )
    ) : null;

  return (
    <Shell title="Parcours">
      <Page>
        <ScrollToTopButton />
        <PageHeader
          kicker="Votre apprentissage"
          title="Parcours"
          description="Apprendre pas à pas, puis réviser et tester votre raisonnement. Une seule prochaine étape, choisie selon votre niveau et vos matières prioritaires."
          action={
            <Link to="/bibliotheque" className="text-sm text-muted hover:text-fg">
              Bibliothèque →
            </Link>
          }
        />

        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted">
          <span className="inline-flex min-h-8 items-center rounded-full bg-card px-3 py-1 font-medium text-fg shadow-[var(--shadow-border)]">
            Niveau {studyLabel}
          </span>
          {profile.prioritySubjects.length > 0 ? (
            <span className="min-w-0">
              Priorité : <span className="font-medium text-fg">{profile.prioritySubjects.join(", ")}</span>
            </span>
          ) : null}
          <Link to="/profil" className="font-medium text-primary hover:underline">
            Modifier mon profil
          </Link>
        </div>

        {selectedPlan ? (
          <section
            className="mt-5 overflow-hidden rounded-[var(--radius-xl)] bg-card shadow-[var(--shadow-md)]"
            data-recommended-plan={selectedPlan.id}
            aria-labelledby="parcours-recommande-titre"
          >
            <div className="border-b border-border bg-primary-soft/60 p-4 md:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="optimus-kicker text-[11px] font-medium uppercase tracking-[0.16em]">
                    Parcours recommandé
                  </p>
                  <h2
                    id="parcours-recommande-titre"
                    className="mt-1 font-display text-2xl font-medium tracking-tight md:text-3xl"
                  >
                    {selectedPlan.label}
                  </h2>
                  <p className="mt-1 text-sm text-muted">
                    {selectedPlan.specialtyLabel} · {selectedPlan.steps.length} étapes ·{" "}
                    {selectedPlan.doneCount} terminée{selectedPlan.doneCount > 1 ? "s" : ""}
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
                  ariaLabel={`Progression du parcours ${selectedPlan.label}`}
                />
                <span className="font-mono text-[11px] tabular-nums text-muted">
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
                {current && currentDeck ? (
                  <Link
                    to="/learn/$deckId"
                    params={{ deckId: current.deckId }}
                    search={search}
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
                )}
                {current ? (
                  <Link
                    to="/parcours/$deckId"
                    params={{ deckId: current.deckId }}
                    className="inline-flex min-h-11 items-center text-sm font-medium text-muted hover:text-fg"
                  >
                    Voir le détail de l'étape
                    <ArrowRight className="ml-1 size-4" aria-hidden />
                  </Link>
                ) : null}
              </div>

              {current ? (
                <div className="mt-3 rounded-[var(--radius-lg)] bg-bg/70 p-3.5 shadow-[var(--shadow-border)]">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-subtle">
                    Prochaine étape
                  </p>
                  <p className="mt-1 font-medium leading-snug text-fg">
                    {current.label} — {current.title}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {current.level ? `${LEVEL_LABEL[current.level]} · ` : ""}
                    {isLocked
                      ? "Premium — aperçu gratuit disponible"
                      : current.progress > 0
                        ? `${current.progress}% parcouru`
                        : "Pas encore commencée"}
                  </p>
                </div>
              ) : (
                <div className="mt-3 flex items-start gap-2 rounded-[var(--radius-lg)] bg-success/10 p-3.5 text-sm text-success shadow-[var(--shadow-border)]">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>Toutes les étapes de ce parcours sont validées.</span>
                </div>
              )}

              {isLocked ? (
                <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-muted">
                  <Lock className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
                  <span>
                    Cette étape est verrouillée. L'aperçu gratuit de 3 questions reste
                    disponible, sans modifier les règles d'accès Premium.
                  </span>
                </p>
              ) : null}
            </div>
          </section>
        ) : (
          <section className="mt-6 rounded-[var(--radius-xl)] bg-card p-5 shadow-[var(--shadow-border)]">
            <p className="text-sm text-muted">
              Le catalogue se charge. Les parcours apparaîtront dès que les modules seront
              disponibles.
            </p>
          </section>
        )}

        {selectedPlan ? (
          <section className="mt-10">
            <SectionTitle
              kicker="Ta route"
              title="Les étapes"
              action={
                <span className="text-xs text-muted">
                  {selectedPlan.doneCount}/{selectedPlan.steps.length} terminées
                </span>
              }
            />
            <LearningPath plan={selectedPlan} currentAction={currentAction} />
          </section>
        ) : null}

        <section className="mt-10">
          <SectionTitle
            kicker="Aujourd'hui"
            title="Mon objectif de séance"
            action={<span className="text-xs text-muted">{goals.length}/3</span>}
          />
          <p className="mb-3 text-sm leading-relaxed text-muted">
            Cocher ici choisit une intention personnelle pour la journée. Une étape, elle,
            ne se coche que lorsque sa progression réelle est terminée.
          </p>
          {goals.length > 0 ? (
            <ul className="space-y-2">
              {goals.map((goal) => (
                <SessionGoalRow
                  key={goal.id}
                  goal={goal}
                  checked={personalGoals.includes(goal.id)}
                  onToggle={() => toggleGoal(goal.id)}
                  plan={selectedPlan}
                  current={current}
                  accessibleCase={accessibleCase}
                  search={search}
                />
              ))}
            </ul>
          ) : (
            <p className="rounded-[var(--radius-lg)] bg-card p-4 text-sm text-muted shadow-[var(--shadow-border)]">
              Aucun objectif n'est proposé pour l'instant : avance dans une étape accessible
              et les prochaines actions apparaîtront ici.
            </p>
          )}
        </section>

        <section className="mt-12">
          <SectionTitle
            kicker="Toujours disponible"
            title="Explorer les parcours"
            action={
              <Link to="/bibliotheque" className="text-sm text-muted hover:text-fg">
                Bibliothèque complète →
              </Link>
            }
          />
          <p className="mb-4 text-sm leading-relaxed text-muted">
            Le parcours recommandé est une suggestion. Choisis-en un autre ci-dessous : il
            s'affichera en haut de la page. Le catalogue complet reste dans la bibliothèque.
          </p>
          <ParcoursExplorer
            groups={explorerGroups}
            selectedPlanId={selectedPlan?.id ?? null}
            onSelect={setSelectedPlanId}
          />
          <p role="status" className="sr-only">
            {selectedPlan ? `Parcours affiché : ${selectedPlan.label}` : ""}
          </p>
        </section>
      </Page>
    </Shell>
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
}: {
  goal: SessionGoal;
  checked: boolean;
  onToggle: () => void;
  plan: ParcoursPlan | null;
  current: ParcoursStep | null;
  accessibleCase: AccessibleCase | null;
  search: ReturnType<typeof currentLessonSearch>;
}) {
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
          Mon objectif du jour
        </label>
        {goal.id === "current-step" && plan && current ? (
          <Link
            to="/learn/$deckId"
            params={{ deckId: current.deckId }}
            search={search}
            className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
          >
            Ouvrir l'étape
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        ) : goal.id === "review" ? (
          <Link
            to="/revue"
            search={{ mode: "revue" }}
            className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
          >
            Réviser maintenant
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        ) : goal.id === "case" && accessibleCase ? (
          <Link
            to="/cas/$caseId"
            params={{ caseId: accessibleCase.id }}
            className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
          >
            Ouvrir le cas
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        ) : null}
      </div>
    </li>
  );
}
