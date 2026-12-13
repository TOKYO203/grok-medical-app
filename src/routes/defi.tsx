import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, CalendarCheck, RotateCcw, Sparkles, Target, Timer, Trophy } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { QuizPlayer, type QuizItem } from "@/components/quiz-player";
import { Page, PageHeader, Shell } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { questionXp } from "@/core/quiz-engine";
import {
  canPlayDailyChallenge,
  DAILY_CHALLENGE_BONUS_XP,
  DAILY_CHALLENGE_DURATION_SECONDS,
  DAILY_CHALLENGE_PASS_RATIO,
  DAILY_CHALLENGE_QUESTIONS,
  dailyChallengeDayKey,
  dailyChallengeQuestions,
} from "@/lib/daily-challenge";
import { dailyQuestionQuota, isTrialActive } from "@/lib/daily-quota";
import { useExperiencePreferences } from "@/lib/use-experience-preferences";
import { cn, todayKey } from "@/lib/utils";
import { BUILTIN_DECKS } from "@/content/catalog";
import { seedBuiltinDecks } from "@/state/builtin-decks";
import { hasAccess, hasEntitlement, useAllDecks, useOptimus } from "@/state/store";

// G51 — code-splitting : le store ne charge plus le catalogue ; cette route
// sème le cache des decks intégrés (évalué côté serveur comme côté client).
seedBuiltinDecks(BUILTIN_DECKS);

export const Route = createFileRoute("/defi")({ component: DailyChallengePage });

const TIMER_TICK_MS = 500;
const PASS_LABEL = Math.round(DAILY_CHALLENGE_PASS_RATIO * DAILY_CHALLENGE_QUESTIONS);

type ChallengePhase = "idle" | "running" | "results";

type ChallengeReport = {
  score: number;
  total: number;
  bonusXp: number;
  credited: boolean;
  timedOut: boolean;
  /** Durée effective de la tentative, en secondes. */
  secondsUsed: number;
};

function formatClock(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/**
 * `prefers-reduced-motion` — la célébration du Lot 13 (`optimus-session-complete`)
 * n'est jouée que si l'utilisateur n'a pas demandé moins d'animations. La règle
 * CSS globale de `styles.css` neutralise de toute façon toute animation sous
 * cette préférence ; ce hook évite en plus de MONTER la classe d'animation.
 */
function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(query.matches);
    const onChange = () => setReduced(query.matches);
    query.addEventListener?.("change", onChange);
    return () => query.removeEventListener?.("change", onChange);
  }, []);
  return reduced;
}

function DailyChallengePage() {
  const hydrated = useOptimus((s) => s.hydrated);
  const decks = useAllDecks();
  const entitlements = useOptimus((s) => s.entitlements);
  const profile = useOptimus((s) => s.profile);
  const recordAnswer = useOptimus((s) => s.recordAnswer);
  const completeDailyChallenge = useOptimus((s) => s.completeDailyChallenge);
  const daily = useOptimus((s) => s.daily);
  const premiumTrial = useOptimus((s) => s.premiumTrial);
  const dailyChallenge = useOptimus((s) => s.dailyChallenge);
  const { preferences } = useExperiencePreferences();
  const prefersReducedMotion = usePrefersReducedMotion();

  // « Catalogue non prêt » : les decks arrivent en asynchrone (public/data/*.json).
  // Tant que le premier rendu client n'a pas eu lieu ET que le store n'est pas
  // hydraté, on affiche un squelette plutôt qu'un faux « aucune question ».
  // Le délai de grâce évite un squelette éternel si le catalogue ne répond pas :
  // au pire, l'écran honnête « aucune question disponible » prend le relais.
  const [mounted, setMounted] = useState(false);
  const [catalogWaitExpired, setCatalogWaitExpired] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (decks.length > 0) {
      setCatalogWaitExpired(true);
      return;
    }
    const id = window.setTimeout(() => setCatalogWaitExpired(true), 1500);
    return () => window.clearTimeout(id);
  }, [decks.length]);

  const unlocked = useMemo(
    () => decks.filter((deck) => hasAccess(deck, entitlements, profile.tier)),
    [decks, entitlements, profile.tier],
  );
  // D4 — les réponses passent par `recordAnswer` : le défi consomme le quota
  // gratuit comme une session normale. On refuse donc de lancer un défi qui
  // s'ouvrirait sur le panneau « quota du jour » de QuizPlayer.
  const quota = dailyQuestionQuota({
    daily,
    todayKey: todayKey(),
    isPremium:
      hasEntitlement("OPTIMUS_PRO", entitlements) || isTrialActive(premiumTrial, Date.now()),
  });

  const [phase, setPhase] = useState<ChallengePhase>("idle");
  const [items, setItems] = useState<QuizItem[]>([]);
  const [report, setReport] = useState<ChallengeReport | null>(null);
  const [remaining, setRemaining] = useState(DAILY_CHALLENGE_DURATION_SECONDS);
  const [startError, setStartError] = useState(false);

  const totalRef = useRef(0);
  const scoreRef = useRef(0);
  const startedAtRef = useRef(0);
  const deadlineRef = useRef(0);
  const finishedRef = useRef(false);

  const pool = useMemo(
    () =>
      unlocked.flatMap((deck) =>
        deck.questions.map((question) => ({
          question,
          deckId: deck.id,
          deckTitle: deck.title,
        })),
      ),
    [unlocked],
  );
  const noContent = pool.length === 0;

  const today = dailyChallengeDayKey(new Date());
  const canPlay = canPlayDailyChallenge(dailyChallenge.lastPlayed, new Date());

  /**
   * Fin de tentative — UN SEUL passage (`finishedRef`) : c'est ce garde qui
   * garantit le bonus unique côté route ; le store le re-vérifie de toute façon
   * avec le verrou du jour local.
   */
  const finishChallenge = useCallback(
    (opts: { timedOut: boolean; correct?: number }) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      const total = totalRef.current;
      if (total <= 0) {
        setPhase("idle");
        return;
      }
      const score = Math.max(0, Math.min(total, opts.correct ?? scoreRef.current));
      const secondsUsed = Math.min(
        DAILY_CHALLENGE_DURATION_SECONDS,
        Math.max(0, Math.round((Date.now() - startedAtRef.current) / 1000)),
      );
      const outcome = completeDailyChallenge({ score, total });
      setReport({
        score,
        total,
        bonusXp: outcome.bonusXp,
        credited: outcome.credited,
        timedOut: opts.timedOut,
        secondsUsed,
      });
      setPhase("results");
    },
    [completeDailyChallenge],
  );

  // Chronomètre — même modèle que l'épreuve blanche (E44) : à l'expiration, le
  // défi se termine seul et les questions restées sans réponse comptent comme
  // fausses.
  useEffect(() => {
    if (phase !== "running") return;
    const id: ReturnType<typeof setInterval> = setInterval(() => {
      const left = Math.max(0, Math.ceil((deadlineRef.current - Date.now()) / 1000));
      setRemaining(left);
      if (left <= 0) finishChallenge({ timedOut: true });
    }, TIMER_TICK_MS);
    return () => clearInterval(id);
  }, [phase, finishChallenge]);

  function startChallenge() {
    if (quota.blocked || noContent) return;
    try {
      const drawn = dailyChallengeQuestions(pool, DAILY_CHALLENGE_QUESTIONS, today);
      if (drawn.length === 0) {
        setStartError(true);
        return;
      }
      const nextItems: QuizItem[] = drawn.map((row) => ({
        question: row.question,
        deckId: row.deckId,
        deckTitle: row.deckTitle,
      }));
      totalRef.current = nextItems.length;
      scoreRef.current = 0;
      finishedRef.current = false;
      startedAtRef.current = Date.now();
      deadlineRef.current = Date.now() + DAILY_CHALLENGE_DURATION_SECONDS * 1000;
      setStartError(false);
      setItems(nextItems);
      setRemaining(DAILY_CHALLENGE_DURATION_SECONDS);
      setReport(null);
      setPhase("running");
    } catch {
      // Panne inattendue (pool corrompu, moteur indisponible) : message honnête
      // + réessayer, jamais un écran vide.
      setStartError(true);
    }
  }

  // Squelette : catalogue qui n'a pas encore répondu.
  if (!mounted || !hydrated || (decks.length === 0 && !catalogWaitExpired)) {
    return <ChallengeSkeleton />;
  }

  return (
    <Shell title="Défi du jour">
      <Page
        className="mx-auto max-w-2xl"
        header={
          <PageHeader
            kicker="Rituel quotidien"
            title="Défi du jour"
            description="Cinq questions, soixante secondes, une seule tentative par jour. Un rituel court pour garder le rythme — pas un examen."
          />
        }
      >
        {phase === "running" ? (
          <div className="mt-6" data-daily-challenge="running">
            <div className="mb-5 flex items-center justify-between gap-3 rounded-[var(--radius-lg)] bg-card px-4 py-3 shadow-[var(--shadow-border)]">
              <span className="inline-flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
                <Timer className="size-4" aria-hidden />
                Temps restant
              </span>
              <span
                role="timer"
                aria-live="off"
                aria-label={`Temps restant du défi, ${remaining} secondes`}
                className={cn(
                  "font-mono text-lg font-medium tabular-nums",
                  remaining <= 10 ? "text-danger" : remaining <= 20 ? "text-warn" : "text-fg",
                )}
              >
                <span aria-hidden>{formatClock(remaining)}</span>
                <span className="sr-only">{`${remaining} secondes restantes`}</span>
              </span>
            </div>
            {/*
             * Choix assumé (D1) : quitter ou recharger AVANT la fin ne consomme
             * pas la tentative — seul `completeDailyChallenge` pose le verrou.
             * Le temps, lui, n'est jamais suspendu : le défi s'arrête à 60 s.
             */}
            <p className="mb-4 text-xs leading-relaxed text-muted">
              Le chrono ne s’arrête pas : {DAILY_CHALLENGE_DURATION_SECONDS} secondes pour{" "}
              {items.length} question{items.length > 1 ? "s" : ""}. Quitter avant la fin ne consomme
              pas votre tentative du jour.
            </p>
            <QuizPlayer
              items={items}
              onAnswer={(item, ok, combo) => {
                if (ok) scoreRef.current += 1;
                if (!item.deckId) return;
                recordAnswer({
                  deckId: item.deckId,
                  questionId: item.question.id,
                  ok,
                  xp: questionXp(item.question.difficulty, combo, ok),
                  mode: "defi",
                });
              }}
              onFinish={(summary) => finishChallenge({ timedOut: false, correct: summary.correct })}
              finishLabel="Voir mon résultat"
            />
          </div>
        ) : null}

        {phase === "results" && report ? (
          <ChallengeCelebration
            report={report}
            bestScore={dailyChallenge.bestScore}
            celebrate={preferences.enhancedMotion && !prefersReducedMotion}
          />
        ) : null}

        {phase === "idle" ? (
          <>
            {!canPlay ? (
              <AlreadyPlayedCard bestScore={dailyChallenge.bestScore} />
            ) : startError ? (
              <StartErrorCard onRetry={startChallenge} disabled={quota.blocked || noContent} />
            ) : noContent ? (
              <EmptyState
                className="mt-6"
                icon={Target}
                title="Aucune question disponible"
                description="Le défi se construit à partir des questions de vos modules débloqués. Ouvrez la bibliothèque pour débloquer un premier module, puis revenez."
                action={
                  <Link to="/bibliotheque" className={buttonVariants({})}>
                    Ouvrir la bibliothèque
                  </Link>
                }
              />
            ) : quota.blocked ? (
              <QuotaCard used={quota.used} limit={quota.limit} />
            ) : (
              <section className="premium-hero mt-6 overflow-hidden rounded-[var(--radius-xl)] p-5 text-primary-fg shadow-[var(--shadow-md)]">
                <div className="flex items-start gap-4">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-white/20 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.22)]">
                    <CalendarCheck className="size-5" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="font-display text-2xl font-medium tracking-tight">
                      Prêt pour les cinq questions ?
                    </h2>
                    <p className="mt-2 max-w-md text-sm leading-relaxed opacity-85">
                      Une sélection tirée de vos modules débloqués, la même toute la journée. Une
                      seule tentative : le bonus n’est versé qu’une fois.
                    </p>
                    <div className="mt-4 flex flex-wrap items-center gap-3 text-xs opacity-85">
                      <span className="inline-flex items-center gap-1.5">
                        <Target className="size-4" aria-hidden />
                        {DAILY_CHALLENGE_QUESTIONS} questions
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Timer className="size-4" aria-hidden />
                        {DAILY_CHALLENGE_DURATION_SECONDS} secondes
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Sparkles className="size-4" aria-hidden />+{DAILY_CHALLENGE_BONUS_XP} XP si
                        ≥ {PASS_LABEL}/{DAILY_CHALLENGE_QUESTIONS}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                  <Button
                    onClick={startChallenge}
                    className="w-full bg-bg text-fg hover:bg-bg/90 sm:w-auto"
                  >
                    Lancer le défi
                    <ArrowRight className="size-4" aria-hidden />
                  </Button>
                  <Link
                    to="/"
                    className={buttonVariants({
                      variant: "secondary",
                      className: "w-full sm:w-auto",
                    })}
                  >
                    Retour à l’accueil
                  </Link>
                </div>
              </section>
            )}

            {canPlay && !noContent && !quota.blocked ? (
              <p className="mt-4 text-xs leading-relaxed text-muted">
                Déjà tenté aujourd’hui ? Le défi revient à minuit, heure locale.
              </p>
            ) : null}
          </>
        ) : null}
      </Page>
    </Shell>
  );
}

function AlreadyPlayedCard({ bestScore }: { bestScore: number }) {
  return (
    <section className="optimus-card mt-6 p-6 text-center" data-daily-challenge="already-played">
      <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
        <CalendarCheck className="size-6" aria-hidden />
      </span>
      <h2 className="mt-4 font-display text-2xl font-medium tracking-tight">
        Déjà joué aujourd’hui
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Une seule tentative par jour : le défi revient à minuit, heure locale.
      </p>
      <p className="mt-4 font-display text-3xl font-medium tabular-nums">
        {bestScore}/{DAILY_CHALLENGE_QUESTIONS}
        <span className="ml-1 align-middle text-sm font-normal text-muted">meilleur score</span>
      </p>
      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
        <Link to="/" className={buttonVariants({ className: "w-full sm:w-auto" })}>
          Retour à l’accueil
        </Link>
        <Link
          to="/revue"
          search={{ mode: "today" }}
          className={buttonVariants({ variant: "secondary", className: "w-full sm:w-auto" })}
        >
          Continuer une session
        </Link>
      </div>
    </section>
  );
}

function StartErrorCard({ onRetry, disabled }: { onRetry: () => void; disabled: boolean }) {
  return (
    <section className="optimus-card mt-6 p-6" role="alert">
      <h2 className="font-display text-xl font-medium tracking-tight">
        Impossible de préparer le défi
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        La sélection n’a pas pu être générée (catalogue ou session indisponible). Rien n’a été
        consommé : votre tentative du jour est intacte.
      </p>
      <div className="mt-5 flex flex-col gap-2 sm:flex-row">
        <Button onClick={onRetry} disabled={disabled} className="w-full sm:w-auto">
          <RotateCcw className="size-4" aria-hidden />
          Réessayer
        </Button>
        <Link
          to="/"
          className={buttonVariants({ variant: "secondary", className: "w-full sm:w-auto" })}
        >
          Retour à l’accueil
        </Link>
      </div>
    </section>
  );
}

function QuotaCard({ used, limit }: { used: number; limit: number | null }) {
  return (
    <section className="optimus-card mt-6 p-6" role="status">
      <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-warn/15 text-warn">
        <Timer className="size-6" aria-hidden />
      </span>
      <h2 className="mt-4 text-center font-display text-2xl font-medium tracking-tight">
        Quota du jour atteint
      </h2>
      <p className="mt-2 text-center text-sm leading-relaxed text-muted">
        Le défi se joue avec des questions réelles : votre dose gratuite (
        {Math.min(used, limit ?? used)}/{limit} questions aujourd’hui) est déjà complète. Il revient
        demain, ou passez à Optimus Pro pour des questions illimitées.
      </p>
      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
        <Link to="/pro" className={buttonVariants({ className: "w-full sm:w-auto" })}>
          Découvrir Optimus Pro
        </Link>
        <Link
          to="/"
          className={buttonVariants({ variant: "secondary", className: "w-full sm:w-auto" })}
        >
          Retour à l’accueil
        </Link>
      </div>
    </section>
  );
}

/**
 * Célébration du Lot 13 — même vocabulaire visuel que la fin de session
 * (`optimus-card` + `optimus-session-complete`, trophée, score, XP, prochaine
 * étape), en version « défi » : bonus du jour + retour demain.
 */
function ChallengeCelebration({
  report,
  bestScore,
  celebrate,
}: {
  report: ChallengeReport;
  bestScore: number;
  celebrate: boolean;
}) {
  const percent =
    report.total > 0 ? Math.round((report.score / report.total) * 100) : 0;
  const passed = report.total > 0 && report.score / report.total >= DAILY_CHALLENGE_PASS_RATIO;

  return (
    <section
      className={cn(
        "optimus-card mt-6 overflow-hidden p-6",
        celebrate && "optimus-session-complete",
      )}
      data-daily-challenge="results"
      role="status"
      aria-live="polite"
    >
      <div className="text-center">
        <span
          className={cn(
            "mx-auto flex size-12 items-center justify-center rounded-[var(--radius-md)]",
            passed ? "bg-primary-soft text-primary" : "bg-secondary text-muted",
          )}
        >
          <Trophy className="size-6" aria-hidden />
        </span>
        <p className="mt-3 text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
          {report.timedOut ? "Temps écoulé" : "Défi terminé"}
        </p>
        <h2 className="mt-1 font-display text-3xl font-medium tracking-tight">
          {report.score}/{report.total}
        </h2>
        <p className="mt-1 text-sm text-muted">{percent} % de bonnes réponses</p>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-2">
        <div className="rounded-[var(--radius-md)] bg-secondary p-3 text-center">
          <p className="font-display text-xl font-medium tabular-nums text-primary">
            {report.bonusXp > 0 ? `+${report.bonusXp} XP` : "0 XP"}
          </p>
          <p className="mt-0.5 text-[11px] font-medium uppercase tracking-wider text-muted">
            Bonus du défi
          </p>
        </div>
        <div className="rounded-[var(--radius-md)] bg-secondary p-3 text-center">
          <p className="font-display text-xl font-medium tabular-nums">
            {bestScore}/{DAILY_CHALLENGE_QUESTIONS}
          </p>
          <p className="mt-0.5 text-[11px] font-medium uppercase tracking-wider text-muted">
            Meilleur score
          </p>
        </div>
      </div>

      {report.bonusXp > 0 ? (
        <p className="mt-4 rounded-[var(--radius-lg)] bg-primary-soft px-4 py-3 text-sm leading-relaxed text-fg">
          Bonus versé une seule fois aujourd’hui : +{report.bonusXp} XP. Il ne consomme aucune
          question de votre quota gratuit.
        </p>
      ) : (
        <p className="mt-4 rounded-[var(--radius-lg)] bg-secondary px-4 py-3 text-sm leading-relaxed text-muted">
          Pas de bonus cette fois : il faut au moins {PASS_LABEL}/{DAILY_CHALLENGE_QUESTIONS} (
          {Math.round(DAILY_CHALLENGE_PASS_RATIO * 100)} %). Le défi revient demain.
        </p>
      )}

      {!report.credited ? (
        <p className="mt-3 text-xs leading-relaxed text-warn" role="alert">
          Tentative déjà créditée aujourd’hui : aucun bonus supplémentaire n’a été versé.
        </p>
      ) : null}

      <p className="mt-4 text-xs leading-relaxed text-muted">
        {formatClock(report.secondsUsed)} pour {report.total} question
        {report.total > 1 ? "s" : ""} — le chrono du défi reste fixé à{" "}
        {DAILY_CHALLENGE_DURATION_SECONDS} secondes.
      </p>

      <div className="mt-4 rounded-[var(--radius-lg)] bg-secondary px-4 py-3">
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
          Prochaine étape
        </p>
        <p className="mt-1 text-sm leading-relaxed text-fg">
          {report.timedOut
            ? "Le temps a manqué cette fois : retentez demain, le bonus vous attend."
            : "Enchaînez sur une session de révision pendant que c’est frais."}
        </p>
      </div>

      <div className="mt-5 flex flex-col gap-2 sm:flex-row">
        <Link
          to="/revue"
          search={{ mode: "today" }}
          className={buttonVariants({ className: "w-full sm:w-auto" })}
        >
          Continuer une session
          <ArrowRight className="size-4" aria-hidden />
        </Link>
        <Link
          to="/"
          className={buttonVariants({ variant: "secondary", className: "w-full sm:w-auto" })}
        >
          Retour à l’accueil
        </Link>
      </div>
      <p className="mt-3 text-xs text-muted">Revenez demain pour un nouveau défi.</p>
    </section>
  );
}

function ChallengeSkeleton() {
  return (
    <Shell title="Défi du jour">
      <div className="mx-auto max-w-2xl px-5 py-6" aria-busy="true" aria-label="Chargement du défi">
        <div className="optimus-skeleton h-3 w-24 rounded-full" />
        <div className="optimus-skeleton mt-3 h-9 w-56 rounded-[var(--radius-sm)]" />
        <div className="optimus-skeleton mt-2 h-4 w-72 max-w-full rounded-full" />
        <div className="optimus-skeleton mt-6 h-48 rounded-[var(--radius-xl)]" />
        <span className="sr-only">Chargement du défi du jour…</span>
      </div>
    </Shell>
  );
}
