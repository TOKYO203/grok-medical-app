/**
 * « Plan de session » de l'accueil étudiant.
 *
 * Remplace les deux grilles de cartes équivalentes (modes + accès rapide) qui
 * répétaient trois fois les mêmes destinations. Ici, UN itinéraire ordonné :
 * réviser ce qui est dû, combler la lacune la plus réelle, puis se tester.
 *
 * Règle de données : aucune valeur n'est inventée. Chaque étape n'affiche que
 * ce que l'appelant sait déjà — cartes dues, maîtrise réelle de la compétence
 * la plus faible, objectif quotidien. Quand la donnée n'existe pas encore
 * (aucune session jouée), l'étape le dit au lieu de fabriquer une progression.
 */
import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { BookOpen, ChevronRight, ClipboardCheck, RotateCcw } from "lucide-react";
import { SpecialtyCover } from "@/components/content/specialty-cover";
import type { SpecialtyVariant } from "@/components/content/specialty-variant";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";
import { deriveReviewState, deriveTestAction } from "./today-plan-state";

export type TodayPlanGap = { label: string; score: number } | null;

type StepId = "review" | "gap" | "test";
type StepState = "done" | "current" | "next";

/**
 * Vocabulaire visuel du plan (Lot 17). Une étape parle le même langage
 * graphique que les types de contenu : révision → `lecture`, examen → `cas`,
 * lacune/fiche → `generique`, défi → `outil`. Purement décoratif.
 */
export type PlanVisualKind = Extract<
  SpecialtyVariant,
  "lecture" | "cas" | "generique" | "outil"
>;

/**
 * Illustration associée à l'étape EN COURS. Sans étape actionnable (tout est
 * fait, ou aucune donnée mesurée), on retombe sur la fiche : le plan se lit
 * alors comme un récapitulatif, jamais comme une action à lancer.
 */
export function planVisualKind(stepId: StepId | undefined): PlanVisualKind {
  switch (stepId) {
    case "review":
      return "lecture";
    case "test":
      return "cas";
    case "gap":
    default:
      return "generique";
  }
}

/**
 * Petite planche illustrée (72 px) de l'étape en cours. Elle emprunte le
 * vocabulaire graphique des cartes de contenu : révision → `lecture`,
 * examen → `cas`, lacune/fiche → `generique`, défi → `outil`. Dessin vectoriel
 * local (aucune dépendance, aucun binaire), `aria-hidden` car le texte de
 * l'étape porte déjà l'information. Aucune animation.
 */
function PlanStepVisual({ kind }: { kind: PlanVisualKind }) {
  return (
    <span
      aria-hidden="true"
      data-plan-visual={kind}
      className="block size-[72px] shrink-0 overflow-hidden rounded-[var(--radius-lg)] bg-primary-soft"
    >
      <SpecialtyCover decorative variant={kind} className="size-full" />
    </span>
  );
}

type Step = {
  id: StepId;
  title: string;
  body: string;
  cta: string;
  icon: ReactNode;
  done: boolean;
  /** false : la donnée manque (aucune maîtrise mesurée) — pas de lien, pas de faux score. */
  available: boolean;
  /** true : l'étape propose une action réelle et peut porter « Maintenant ». */
  actionable: boolean;
};

const CTA_CLASS =
  "mt-1 inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:text-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function TodayPlan({
  dueCount,
  mastery,
  gap,
  hasContent,
  reviewedToday,
  dailyAnswered,
  dailyGoal,
  reviewLimit,
  quotaBlocked = false,
}: {
  /** Cartes réellement dues (calcul déjà fait par l'accueil). */
  dueCount: number;
  /** Maîtrise globale 0–100 (calcul déjà fait par l'accueil). */
  mastery: number;
  /** Compétence réelle la plus faible, ou null si aucune donnée mesurée. */
  gap: TodayPlanGap;
  /**
   * true si le corpus débloqué contient au moins une question — indépendant de
   * la session du jour. Seul pilote de `deriveReviewState` / `deriveTestAction` :
   * un compte ayant tout vu (aucune carte due, aucune carte neuve) garde son
   * corpus et doit lire « rien à réviser », pas « aucune question disponible ».
   */
  hasContent: boolean;
  /**
   * Cartes réellement révisées aujourd'hui en mode revue (preuve
   * `REVIEW_COMPLETED` du jour) — voir `countReviewedToday`.
   */
  reviewedToday: number;
  /** Questions déjà répondues aujourd'hui. */
  dailyAnswered: number;
  /** Objectif quotidien réel (questions). */
  dailyGoal: number;
  /**
   * Nombre de cartes que la page /revue propose réellement (objectif effectif,
   * même valeur que le tirage du jour). Sert à ne jamais annoncer plus de
   * cartes que la session n'en servira.
   */
  reviewLimit: number;
  /**
   * D1 — quota gratuit épuisé : l'étape « Réviser » ne doit pas ouvrir une
   * session que le lecteur remplacera par son panneau quota.
   */
  quotaBlocked?: boolean;
}) {
  const { t } = useI18n();

  const due = Math.max(0, dueCount);
  const answered = Math.max(0, dailyAnswered);
  const goal = Math.max(0, dailyGoal);
  const limit = Math.max(1, Math.floor(reviewLimit));

  // P1 — l'état vient d'une dérivation pure : « Fait » exige une révision
  // réellement faite aujourd'hui, pas seulement l'absence de carte due.
  const reviewState = deriveReviewState({
    hasContent,
    dueCount: due,
    reviewedToday,
  });
  const reviewAvailable = reviewState !== "unavailable";
  const reviewDone = reviewState === "completed";
  const reviewActionable = reviewState === "due";
  // « Pas de fausse donnée » : sans aucune maîtrise mesurée, l'étape n'affiche
  // ni compétence ni score — elle explique comment les révéler.
  const gapRevealed = mastery > 0 && gap !== null;
  const testDone = goal > 0 && answered >= goal;
  // UX-01C — sans aucune question dans le corpus, l'étape 3 ne peut pas ouvrir
  // un examen vide : la dérivation (pure, testée) renvoie `library` et l'étape
  // devient une simple porte de découverte, jamais l'action du moment.
  const testAction = deriveTestAction(hasContent);
  const testToLibrary = testAction === "library";
  // Une étape qui renvoie vers la bibliothèque ne peut pas être « Fait » : son
  // corps dit qu'aucun contenu n'est disponible et son CTA n'a pas exécuté
  // l'action annoncée par l'objectif quotidien.
  const testStepDone = testDone && !testToLibrary;

  // UX-01B / M3 — la page /revue sert au plus `limit` cartes (même objectif
  // effectif que le tirage du jour) : quand il y a plus de cartes dues que la
  // session n'en propose, on annonce les deux nombres au lieu de laisser croire
  // que toutes seront servies.
  const reviewBody =
    reviewState === "unavailable"
      ? t("dash.plan.reviewNoQuestions")
      : reviewState === "due"
        ? due > limit
          ? t("dash.plan.reviewDueCapped", { count: due, limit })
          : t("dash.plan.reviewDue", { count: due })
        : reviewState === "completed"
          ? t("dash.plan.reviewCompleted")
          : t("dash.plan.reviewNoneDue");

  const steps: Step[] = [
    {
      id: "review",
      title: t("dash.plan.reviewTitle"),
      body: reviewBody,
      cta: t("dash.plan.reviewCta"),
      icon: <RotateCcw className="size-4 shrink-0" aria-hidden />,
      done: reviewDone,
      available: reviewAvailable,
      actionable: reviewActionable,
    },
    {
      id: "gap",
      title: t("dash.plan.gapTitle"),
      body: gapRevealed
        ? t("dash.plan.gapBody", { label: t(gap.label), score: gap.score })
        : t("dash.plan.gapEmpty"),
      cta: t("dash.plan.gapCta"),
      icon: <BookOpen className="size-4 shrink-0" aria-hidden />,
      done: false,
      available: gapRevealed,
      actionable: gapRevealed,
    },
    {
      id: "test",
      title: t("dash.plan.testTitle"),
      body: testToLibrary
        ? t("dash.plan.testNoQuestions")
        : testDone
          ? t("dash.plan.testReached", { goal })
          : t("dash.plan.testProgress", { answered, goal }),
      cta: testToLibrary ? t("dash.plan.testBrowse") : t("dash.plan.testCta"),
      icon: <ClipboardCheck className="size-4 shrink-0" aria-hidden />,
      done: testStepDone,
      available: true,
      // Aucune question : aucun examen possible, donc aucune action du moment.
      actionable: !testToLibrary,
    },
  ];

  // Première étape réellement actionnable et non terminée — c'est elle qu'on
  // désigne comme étape en cours (aria-current="step"). Une étape seulement
  // disponible (rien à réviser) ne peut pas porter « Maintenant ».
  const currentId = steps.find((step) => step.actionable && !step.done)?.id;
  // Lot 17 — la planche illustrée suit l'étape en cours (aucune logique modifiée).
  const visualKind = planVisualKind(currentId);

  return (
    <section className="mt-6" aria-labelledby="today-plan-title" data-today-plan="true">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="optimus-kicker text-[11px] font-medium uppercase tracking-[0.16em]">
            {t("dash.plan.kicker")}
          </p>
          <h2
            id="today-plan-title"
            className="font-display text-xl font-medium tracking-tight text-fg md:text-2xl"
          >
            {t("dash.plan.title")}
          </h2>
        </div>
        <PlanStepVisual kind={visualKind} />
      </div>
      <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">{t("dash.plan.subtitle")}</p>

      <ol className="mt-4 space-y-2">
        {steps.map((step, index) => {
          const state: StepState =
            step.done && step.available ? "done" : step.id === currentId ? "current" : "next";

          return (
            <li
              key={step.id}
              aria-current={state === "current" ? "step" : undefined}
              className={cn(
                "rounded-[var(--radius-lg)] border p-3 shadow-[var(--shadow-border)]",
                state === "current" ? "border-primary/45 bg-card" : "border-border bg-card/60",
              )}
            >
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-full font-mono text-sm tabular-nums",
                    state === "current"
                      ? "bg-primary text-primary-fg"
                      : state === "done"
                        ? "bg-primary-soft text-primary"
                        : "bg-secondary text-muted",
                  )}
                >
                  {index + 1}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span
                      className={cn(
                        "shrink-0",
                        state === "current" ? "text-primary" : "text-muted",
                      )}
                    >
                      {step.icon}
                    </span>
                    <h3
                      className={cn(
                        "text-sm font-medium",
                        step.available ? "text-fg" : "text-muted",
                      )}
                    >
                      {step.title}
                    </h3>
                    {step.done || step.actionable ? (
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.12em]",
                          state === "current" ? "bg-primary-soft text-fg" : "text-muted",
                        )}
                      >
                        {state === "done"
                          ? t("dash.plan.statusDone")
                          : state === "current"
                            ? t("dash.plan.statusNow")
                            : t("dash.plan.statusNext")}
                      </span>
                    ) : null}
                  </div>

                  <p className="mt-1 text-xs leading-relaxed text-muted">{step.body}</p>

                  {/* Rien de dû et rien de révisé : état distinct, jamais
                      « Fait » ; on propose d'apprendre au lieu d'ouvrir une
                      revue vide. */}
                  {step.id === "review" && reviewState === "due" ? (
                    quotaBlocked ? (
                      <span
                        data-review-quota-reached="true"
                        className="mt-1 inline-flex min-h-[44px] items-center text-sm text-muted"
                      >
                        Quota du jour atteint — revenez demain.
                      </span>
                    ) : (
                      <Link to="/revue" search={{ mode: "revue" }} className={CTA_CLASS}>
                        {t("dash.plan.reviewCta")}
                        <ChevronRight className="size-4 shrink-0" aria-hidden />
                      </Link>
                    )
                  ) : null}
                  {step.id === "review" && reviewState === "none-due" ? (
                    <Link to="/bibliotheque" className={CTA_CLASS}>
                      {t("dash.plan.reviewLearnCta")}
                      <ChevronRight className="size-4 shrink-0" aria-hidden />
                    </Link>
                  ) : null}
                  {step.id === "gap" && step.available ? (
                    <Link to="/parcours" className={CTA_CLASS}>
                      {step.cta}
                      <ChevronRight className="size-4 shrink-0" aria-hidden />
                    </Link>
                  ) : null}
                  {step.id === "test" && testToLibrary ? (
                    <Link to="/bibliotheque" className={CTA_CLASS}>
                      {step.cta}
                      <ChevronRight className="size-4 shrink-0" aria-hidden />
                    </Link>
                  ) : null}
                  {step.id === "test" && !testToLibrary ? (
                    <Link to="/examen" className={CTA_CLASS}>
                      {step.cta}
                      <ChevronRight className="size-4 shrink-0" aria-hidden />
                    </Link>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
