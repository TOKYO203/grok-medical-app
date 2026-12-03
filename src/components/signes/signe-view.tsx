import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronLeft,
  Flame,
  GraduationCap,
  Lightbulb,
  Sparkles,
  X,
} from "lucide-react";
import type { SigneItem } from "@/core/signes/types";
import { SigneFigure } from "@/components/signes/signe-image";
import { cn } from "@/lib/utils";

const CATEGORY_LABEL: Record<SigneItem["category"], string> = {
  syndrome: "syndrome",
  triade: "triade",
  tetrade: "tétrade",
  signe: "signe clinique",
  symptome: "symptôme",
};

/**
 * LA CARTE D'ENTRAÎNEMENT — raisonnement inversé.
 *
 * L'ordre est le produit : le cas d'abord (aucun indice), la déduction ensuite,
 * la révélation enfin. On ne montre jamais les signes avant que l'utilisateur
 * se soit engagé. Un indice facultatif est disponible, et les touches 1-9
 * répondent au clavier.
 */
export function SigneView({
  item,
  chapterTitle,
  position,
  total,
  streak,
  onAnswer,
  onNext,
  onOpenFiche,
  onExit,
}: {
  item: SigneItem;
  chapterTitle?: string;
  position: number;
  total: number;
  streak: number;
  onAnswer: (correct: boolean) => void;
  onNext: () => void;
  onOpenFiche: () => void;
  onExit: () => void;
}) {
  const [step, setStep] = useState<"case" | "deduction" | "reveal">("case");
  const [selected, setSelected] = useState<number | null>(null);
  const [hint, setHint] = useState(false);
  const revealRef = useRef<HTMLDivElement | null>(null);

  const correct = selected !== null && selected === item.correctIndex;

  useEffect(() => {
    if (step !== "deduction") return;
    const onKeyDown = (event: KeyboardEvent) => {
      const option = Number(event.key);
      if (Number.isInteger(option) && option >= 1 && option <= item.options.length) {
        event.preventDefault();
        setSelected(option - 1);
        setStep("reveal");
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [item.options.length, step]);

  useEffect(() => {
    if (step !== "reveal") return;
    revealRef.current?.focus();
  }, [step]);

  function choose(index: number) {
    setSelected(index);
    setStep("reveal");
    onAnswer(index === item.correctIndex);
  }

  return (
    <div className="space-y-4" data-signe-step={step} data-signe-id={item.id}>
      {step === "case" && (
        <div className="optimus-card overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-border/70 px-5 py-3">
            <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">
              <Sparkles className="size-3.5" aria-hidden />
              Le cas
            </p>
            <div className="flex items-center gap-2">
              {streak > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-warn/12 px-2 py-0.5 text-[10px] font-medium text-warn">
                  <Flame className="size-3" aria-hidden /> {streak}
                </span>
              ) : null}
              <span className="font-mono text-[11px] tabular-nums text-muted">
                {position} / {total}
              </span>
            </div>
          </div>
          <div className="p-5">
            {chapterTitle ? (
              <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">{chapterTitle}</p>
            ) : null}
            <p className="mt-2 font-display text-xl leading-relaxed sm:text-2xl" data-signe-case>
              {item.clinicalCase}
            </p>

            {hint ? (
              <div className="mt-4 rounded-[var(--radius-md)] border border-accent/30 bg-accent/8 p-3 text-sm" role="status">
                <p className="font-medium text-accent">Indice</p>
                <p className="mt-1 text-muted">
                  C'est un <strong className="text-fg">{CATEGORY_LABEL[item.category]}</strong> qui
                  associe {item.signs.length} signes. Le premier : « {item.signs[0]} ».
                </p>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setHint(true)}
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-muted transition-colors hover:text-fg"
              >
                <Lightbulb className="size-3.5" aria-hidden /> Un indice ?
              </button>
            )}

            <div className="mt-6 flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => setStep("deduction")}
                className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-[var(--radius-md)] bg-primary px-4 text-sm font-medium text-primary-fg transition-transform active:scale-[0.99]"
                data-signe-start
              >
                Déduire le {CATEGORY_LABEL[item.category]}
                <ArrowRight className="size-4" aria-hidden />
              </button>
              <button
                type="button"
                onClick={onExit}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-[var(--radius-md)] px-4 text-sm text-muted transition-colors hover:text-fg"
              >
                <ChevronLeft className="size-4" aria-hidden /> Le livre
              </button>
            </div>
          </div>
        </div>
      )}

      {step === "deduction" && (
        <div className="optimus-card p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">La déduction</p>
          <p className="mt-2 font-display text-xl leading-snug sm:text-2xl">{item.question}</p>
          <p className="mt-1 text-xs text-muted">
            Touche 1 à {item.options.length} au clavier, ou cliquez.
          </p>
          <div className="mt-4 space-y-2">
            {item.options.map((option, index) => (
              <button
                type="button"
                key={option}
                onClick={() => choose(index)}
                className="group flex w-full items-center gap-3 rounded-[var(--radius-md)] border border-border bg-card p-3 text-left text-sm transition-colors hover:border-primary/45 hover:bg-secondary/60"
                data-signe-option={index}
              >
                <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-secondary font-mono text-[11px] text-muted group-hover:border-primary/40 group-hover:text-primary">
                  {index + 1}
                </span>
                <span className="flex-1">{option}</span>
                <ArrowRight className="size-4 shrink-0 text-muted opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setStep("case")}
            className="mt-4 text-xs text-muted underline decoration-dotted underline-offset-2 hover:text-fg"
          >
            Relire le cas
          </button>
        </div>
      )}

      {step === "reveal" && (
        <div
          className="optimus-card optimus-feedback-panel overflow-hidden"
          ref={revealRef}
          tabIndex={-1}
          aria-live="polite"
        >
          <div
            className={cn(
              "flex items-center gap-2 px-5 py-3 text-sm font-medium",
              correct ? "bg-success/12 text-success" : "bg-danger/10 text-danger",
            )}
            data-signe-verdict={correct ? "correct" : "incorrect"}
          >
            {correct ? <Check className="size-4" aria-hidden /> : <X className="size-4" aria-hidden />}
            {correct ? "Bonne déduction !" : `Réponse attendue : ${item.options[item.correctIndex]}`}
            {correct && streak > 1 ? (
              <span className="ml-auto inline-flex items-center gap-1 text-[11px] optimus-combo-pulse">
                <Flame className="size-3" aria-hidden /> {streak} d'affilée
              </span>
            ) : null}
          </div>

          <div className="p-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">La révélation</p>
            <h2 className="mt-1 font-display text-2xl font-medium leading-tight text-accent sm:text-3xl">
              {item.disease}
            </h2>

            <div className="mt-4 rounded-[var(--radius-md)] bg-secondary/50 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Les signes</p>
              <ul className="mt-2 space-y-1.5">
                {item.signs.map((sign, index) => (
                  <li key={sign} className="flex gap-2 text-sm font-medium">
                    <span className="font-mono text-[11px] text-accent">{index + 1}.</span>
                    <span>{sign}</span>
                  </li>
                ))}
              </ul>
            </div>

            {item.images?.[0] ? (
              <div className="mt-4">
                <SigneFigure image={item.images[0]} />
                {item.images.length > 1 ? (
                  <p className="mt-1 text-[11px] text-muted">
                    + {item.images.length - 1} autre{item.images.length > 2 ? "s" : ""} illustration
                    {item.images.length > 2 ? "s" : ""} dans la fiche complète.
                  </p>
                ) : null}
              </div>
            ) : null}

            {item.explanation ? (
              <p className="mt-4 text-sm leading-relaxed text-muted">{item.explanation}</p>
            ) : null}

            {item.pearl ? (
              <div className="mt-4 rounded-[var(--radius-md)] border border-accent/30 bg-accent/8 p-3">
                <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-accent">
                  <Lightbulb className="size-3" aria-hidden /> La pépite
                </p>
                <p className="mt-1 text-sm leading-relaxed">{item.pearl}</p>
              </div>
            ) : null}

            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={onNext}
                className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-[var(--radius-md)] bg-primary px-4 text-sm font-medium text-primary-fg"
              >
                {position < total ? "Cas suivant" : "Voir le bilan"}
                <ArrowRight className="size-4" aria-hidden />
              </button>
              <button
                type="button"
                onClick={onOpenFiche}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-[var(--radius-md)] border border-border px-4 text-sm font-medium transition-colors hover:bg-secondary"
              >
                <BookOpen className="size-4" aria-hidden /> Fiche complète
              </button>
            </div>

            {!correct ? (
              <button
                type="button"
                onClick={() => {
                  setSelected(null);
                  setStep("case");
                  setHint(false);
                }}
                className="mt-3 inline-flex items-center gap-1 text-xs text-muted underline decoration-dotted underline-offset-2 hover:text-fg"
              >
                <GraduationCap className="size-3" aria-hidden /> Rejouer ce cas
              </button>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
