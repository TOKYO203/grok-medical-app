import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Check, Circle, CircleDashed, Clock3, Lock, Play } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { LEVEL_LABEL } from "@/core/curriculum";
import type { ParcoursPlan, ParcoursStep } from "@/lib/parcours/plan";
import { cn } from "@/lib/utils";

const STATE_TEXT: Record<ParcoursStep["state"], string> = {
  done: "Terminée",
  current: "En cours",
  upcoming: "À venir",
  locked: "Verrouillée",
  unavailable: "Bientôt disponible",
};

function stepAriaLabel(plan: ParcoursPlan, step: ParcoursStep, index: number): string {
  const base = `Étape ${index + 1} sur ${plan.steps.length} — ${step.label} : ${step.title}`;
  if (step.state === "done") return `${base}, terminée`;
  if (step.state === "unavailable") return `${base}, bientôt disponible`;
  if (step.state === "locked") return `${base}, verrouillée — aperçu gratuit disponible`;
  if (step.state === "current") return `${base}, en cours`;
  return `${base}, à venir`;
}

function StepIcon({ step }: { step: ParcoursStep }) {
  if (step.state === "done") {
    return (
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-success/15 text-success shadow-[var(--shadow-border)]">
        <Check className="size-4" aria-hidden />
      </span>
    );
  }
  if (step.state === "current") {
    return (
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-fg shadow-[var(--shadow-soft)]">
        <Play className="size-4 fill-current" aria-hidden />
      </span>
    );
  }
  if (step.state === "locked") {
    return (
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-muted shadow-[var(--shadow-border)]">
        <Lock className="size-4" aria-hidden />
      </span>
    );
  }
  if (step.state === "unavailable") {
    return (
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-subtle shadow-[var(--shadow-border)]">
        <CircleDashed className="size-4" aria-hidden />
      </span>
    );
  }
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-card text-muted shadow-[var(--shadow-border)]">
      <Circle className="size-3.5" aria-hidden />
    </span>
  );
}

function StepBody({ step, index }: { step: ParcoursStep; index: number }) {
  const statusText =
    step.state === "current" && step.progress === 0 ? "À commencer" : STATE_TEXT[step.state];

  return (
    <>
      <StepIcon step={step} />
      {/* A11Y-6 — conteneur <div> : il enveloppe la barre <Progress> (bloc),
          un <span> ne peut pas la contenir sans DOM invalide. */}
      <div className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-subtle">
            Étape {index + 1}
          </span>
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold",
              step.state === "done" && "bg-success/15 text-success",
              step.state === "current" && "bg-primary-soft text-primary",
              step.state === "upcoming" && "bg-secondary text-muted",
              step.state === "locked" && "bg-secondary text-muted",
              step.state === "unavailable" && "bg-secondary text-subtle",
            )}
          >
            {step.state === "done" ? <Check className="size-3" aria-hidden /> : null}
            {step.state === "locked" ? <Lock className="size-3" aria-hidden /> : null}
            {statusText}
          </span>
          {step.level ? (
            <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted">
              {LEVEL_LABEL[step.level]}
            </span>
          ) : null}
        </span>

        <span className="mt-1.5 block text-sm font-medium leading-snug text-fg">
          {step.label} — {step.title}
        </span>
        {step.subtitle ? (
          <span className="mt-0.5 block text-xs leading-relaxed text-muted">{step.subtitle}</span>
        ) : null}

        {step.questionCount > 0 ? (
          <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-subtle">
            <Clock3 className="size-3" aria-hidden />~{step.minutes} min · {step.questionCount}{" "}
            questions
          </span>
        ) : null}

        {step.progress > 0 && step.state !== "done" ? (
          <div className="mt-2 flex items-center gap-2">
            <Progress
              className="h-1 flex-1"
              value={step.progress}
              barClassName="optimus-progress-fill"
              ariaLabel={`Avancement — ${step.label} : ${step.title}`}
            />
            <span className="font-mono text-[10px] tabular-nums text-subtle">{step.progress}%</span>
          </div>
        ) : null}

        {step.state === "locked" ? (
          <span className="mt-1.5 block text-[11px] leading-relaxed text-subtle">
            Contenu Premium — essaie 3 questions avant de débloquer le module.
          </span>
        ) : null}
        {step.state === "unavailable" ? (
          <span className="mt-1.5 block text-[11px] leading-relaxed text-subtle">
            Cette étape n'est pas encore ouverte. Elle n'est pas proposée comme action.
          </span>
        ) : null}
        {step.current ? (
          <span className="mt-1.5 block text-[11px] font-medium leading-relaxed text-primary">
            C'est ton étape actuelle.
          </span>
        ) : null}
      </div>
      {step.state !== "unavailable" ? (
        <ArrowRight className="mt-1.5 size-4 shrink-0 text-subtle" aria-hidden />
      ) : null}
    </>
  );
}

/**
 * Route verticale du parcours.
 *
 * Chaque étape porte un état **textuel** (terminée, en cours, à venir,
 * verrouillée, bientôt disponible) en plus de l'icône : la compréhension ne
 * dépend jamais de la couleur seule. L'étape courante n'est pas un lien
 * englobant — elle reçoit une action secondaire explicite, pour éviter les
 * liens imbriqués et garder une seule action principale sur la page.
 */
export function LearningPath({
  plan,
  currentAction,
  className,
}: {
  plan: ParcoursPlan;
  /** Action secondaire de l'étape courante (lien vers la leçon ou l'aperçu). */
  currentAction?: ReactNode;
  className?: string;
}) {
  return (
    <ol
      className={cn(
        "relative space-y-2.5 before:absolute before:bottom-6 before:left-[1.125rem] before:top-6 before:w-px before:bg-border-strong",
        className,
      )}
      aria-label={`Étapes du parcours ${plan.label}`}
      data-parcours-plan={plan.id}
    >
      {plan.steps.map((step, index) => {
        const isCurrent = step.current;
        const content = <StepBody step={step} index={index} />;
        const sharedClass = cn(
          "optimus-interactive-card relative flex w-full items-start gap-3 rounded-[var(--radius-lg)] p-3.5 text-left shadow-[var(--shadow-border)] transition-colors motion-reduce:transition-none sm:p-4",
          step.state === "done" && "bg-card",
          step.state === "current" && "bg-primary-soft ring-1 ring-primary/25",
          step.state === "upcoming" && "bg-card hover:bg-secondary/50",
          step.state === "locked" && "bg-card hover:bg-secondary/50",
          step.state === "unavailable" && "bg-secondary/40 opacity-80",
        );

        return (
          <li key={`${plan.id}:${step.deckId}`}>
            {step.state === "unavailable" ? (
              <div
                className={sharedClass}
                aria-disabled="true"
                data-parcours-step={step.deckId}
                data-state={step.state}
              >
                {content}
              </div>
            ) : isCurrent ? (
              <div
                className={sharedClass}
                aria-current="step"
                data-parcours-step={step.deckId}
                data-state={step.state}
                data-current="true"
              >
                <div className="flex w-full flex-col gap-3">
                  <div className="flex items-start gap-3">{content}</div>
                  {currentAction ? <div className="pl-12">{currentAction}</div> : null}
                </div>
              </div>
            ) : (
              <Link
                to="/parcours/$deckId"
                params={{ deckId: step.deckId }}
                aria-label={stepAriaLabel(plan, step, index)}
                className={cn(
                  sharedClass,
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70",
                )}
                data-parcours-step={step.deckId}
                data-state={step.state}
              >
                {content}
              </Link>
            )}
          </li>
        );
      })}
    </ol>
  );
}
