import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, BookOpen, Check, Flame, Maximize2, Minimize2, RotateCcw, X, Lightbulb } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { MedicalSources, ReportContentError } from "@/components/content-trust";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Progress } from "@/components/ui/progress";
import type { Question } from "@/core/types";
import { comboBonus, questionXp } from "@/core/quiz-engine";
import { track } from "@/lib/analytics/client";
import { emitExperienceFeedback } from "@/lib/experience-feedback";
import { fetchWithAuth } from "@/lib/auth/session";
import { useI18n } from "@/i18n";
import { useExperiencePreferences } from "@/lib/use-experience-preferences";
import { cn, todayKey } from "@/lib/utils";
import { dailyQuestionQuota, isTrialActive } from "@/lib/daily-quota";
import { hasEntitlement, useOptimus } from "@/state/store";

export type QuizItem = {
  question: Question;
  deckTitle?: string;
  deckId?: string;
  deckVersion?: string;
};

/** Réponse renvoyée par /api/quiz/answer pour une question premium sanitisée. */
type RemoteAnswer = {
  correctIndex: number;
  explanation: string;
  sources: Question["sources"];
};

const QUESTION_ARM_DELAY_MS = 500;

/*
 * Lot 13 (M2) — célébration de fin de session, sans librairie ni dépendance.
 * Les keyframes sont déclarées localement (même procédé que `fiche-view` pour
 * sa CSS de lecture) et l'animation n'est ARMÉE que sous
 * `prefers-reduced-motion: no-preference` : sous « reduce », la coche apparaît
 * immédiatement, sans mouvement (en plus de la neutralisation globale).
 */
const CELEBRATION_CSS = `
@media (prefers-reduced-motion: no-preference) {
  .optimus-check-pop {
    animation: optimus-check-pop 420ms var(--ease-out) both;
  }
}
@keyframes optimus-check-pop {
  0% {
    opacity: 0;
    transform: scale(0.72);
  }
  70% {
    opacity: 1;
    transform: scale(1.06);
  }
  100% {
    opacity: 1;
    transform: scale(1);
  }
}`;

const FOCUS_MODE_STORAGE_KEY = "optimus.focusMode";

/*
 * D33 — mode focus (Session 16) : masque l'en-tête mobile et la barre de
 * navigation le temps de la session de quiz. Le choix est mémorisé dans
 * localStorage et réappliqué à la prochaine session ; l'attribut sur <html>
 * est retiré au démontage pour ne pas fuiter sur les autres pages.
 */
function useFocusMode() {
  const [focus, setFocus] = useState(false);

  useEffect(() => {
    let stored = false;
    try {
      stored = window.localStorage.getItem(FOCUS_MODE_STORAGE_KEY) === "on";
    } catch {
      /* stockage indisponible — mode focus non mémorisé */
    }
    if (stored) {
      setFocus(true);
      if (typeof document !== "undefined") {
        document.documentElement.dataset.optimusFocus = "on";
      }
    }
    return () => {
      if (typeof document !== "undefined") {
        delete document.documentElement.dataset.optimusFocus;
      }
    };
  }, []);

  const toggle = () => {
    setFocus((prev) => {
      const next = !prev;
      if (typeof document !== "undefined") {
        document.documentElement.dataset.optimusFocus = next ? "on" : "off";
      }
      try {
        window.localStorage.setItem(FOCUS_MODE_STORAGE_KEY, next ? "on" : "off");
      } catch {
        /* stockage indisponible — le mode reste actif pour cette session */
      }
      return next;
    });
  };

  return { focus, toggle };
}

export function QuizPlayer({
  items,
  onAnswer,
  onFinish,
  finishLabel,
}: {
  items: QuizItem[];
  onAnswer: (item: QuizItem, ok: boolean, combo: number) => void;
  onFinish: (summary: { correct: number; total: number; maxCombo: number }) => void;
  finishLabel?: string;
}) {
  const [sessionItems] = useState(() => items);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  // Lot 13 (M2) — XP RÉELLEMENT gagné dans cette session : la somme des crédits
  // effectivement envoyés au store par `onAnswer` (même barème `questionXp` que
  // les routes). Aucun chiffre n'est estimé à l'écran.
  const [sessionXp, setSessionXp] = useState(0);
  const [answerReady, setAnswerReady] = useState(true);
  // Pentest P2 — questions premium sanitisées : la clé de correction vient du
  // serveur (POST /api/quiz/answer) APRÈS le choix, jamais avant.
  const [remoteAnswer, setRemoteAnswer] = useState<RemoteAnswer | null>(null);
  const [checkState, setCheckState] = useState<"idle" | "checking" | "error">("idle");
  // Modèle freemium (chantier 1) — decks gratuits : la projection publique ne
  // porte plus l'explication. Une session premium/essai peut la récupérer via
  // /api/quiz/answer ; sinon on affiche le bloc « Explication disponible avec
  // Pro » (le gratuit garde la correction juste/faux, pas le pourquoi).
  const [freeExplanation, setFreeExplanation] = useState<{
    status: "idle" | "loading" | "ok" | "locked";
    text?: string;
  }>({ status: "idle" });
  const pendingChoice = useRef<number | null>(null);
  const answerLocked = useRef(false);
  const advanceLocked = useRef(false);
  const unlockTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Session 11 — compteur de temps d'étude : point de départ du lecteur.
  const studyStartedAt = useRef(Date.now());
  const { preferences } = useExperiencePreferences();
  const { t } = useI18n();
  const focusMode = useFocusMode();
  // Modèle freemium (chantier 2) — quota quotidien du gratuit : 10 questions/jour,
  // compteur VISIBLE (annoncé avant la friction, jamais après un échec).
  // Premium (licence active) et essai 7 jours : illimité.
  const daily = useOptimus((s) => s.daily);
  const streak = useOptimus((s) => s.streak);
  const entitlements = useOptimus((s) => s.entitlements);
  const premiumTrial = useOptimus((s) => s.premiumTrial);
  const quota = dailyQuestionQuota({
    daily,
    todayKey: todayKey(),
    isPremium:
      hasEntitlement("OPTIMUS_PRO", entitlements) || isTrialActive(premiumTrial, Date.now()),
  });
  // Une session déjà entamée se termine TOUJOURS : le blocage s'applique au
  // lancement d'une nouvelle session (invariant « annoncé avant la friction »).
  const [quotaBlocked] = useState(() => quota.blocked);
  const item = sessionItems[index];
  const done = index >= sessionItems.length;
  /*
   * Pentest P2 : la révélation dépend de la correction serveur (`checkState`
   * repasse à "idle" une fois la réponse validée). Calculé AVANT les retours
   * anticipés pour que le hook de focus (A11Y-3) puisse le lire sans violer
   * les rules-of-hooks.
   */
  const revealed = picked !== null && checkState === "idle";
  const order = useMemo(() => {
    if (!item) return [];
    return item.question.choices.map((_, i) => i);
  }, [item]);

  useEffect(
    () => () => {
      if (unlockTimer.current) clearTimeout(unlockTimer.current);
    },
    [],
  );

  /*
   * A11Y-3 (WCAG 4.1.3 / 2.4.3) — le panneau de correction est un `role="status"`
   * (donc annoncé) ET reçoit le focus à la révélation : le lecteur d'écran et
   * le clavier atterrissent sur le verdict, sans avoir à le chercher.
   * Le focus n'est déplacé qu'UNE fois par question — à la transition
   * « non révélé → révélé » ; `prevRevealed` empêche toute reprise de focus
   * aux rendus suivants (l'utilisateur peut tabuler librement dans le panneau).
   */
  const feedbackRef = useRef<HTMLDivElement>(null);
  const prevRevealed = useRef(false);
  useEffect(() => {
    if (!revealed) {
      prevRevealed.current = false;
      return;
    }
    if (prevRevealed.current) return;
    prevRevealed.current = true;
    feedbackRef.current?.focus();
  }, [revealed]);

  // Pentest P2 — nouvel état de vérification à chaque question.
  useEffect(() => {
    setRemoteAnswer(null);
    setCheckState("idle");
    setFreeExplanation({ status: "idle" });
    pendingChoice.current = null;
  }, [index]);

  // Modèle freemium — decks gratuits : tentative de récupération de
  // l'explication pour les sessions premium/essai. Tout échec (401/402/404,
  // réseau) retombe sur le bloc « disponible avec Pro », jamais sur une erreur.
  useEffect(() => {
    if (picked === null || checkState !== "idle") return;
    const question = sessionItems[index]?.question;
    if (!question || question.correct === undefined || question.explanation) return;
    if (freeExplanation.status !== "idle") return;
    const deckId = sessionItems[index]?.deckId;
    setFreeExplanation({ status: "loading" });
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetchWithAuth("/api/quiz/answer", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            family: "decks",
            itemId: deckId ?? question.id,
            questionId: question.id,
            choice: picked,
          }),
        });
        if (!response.ok) throw new Error(`http_${response.status}`);
        const data = (await response.json()) as { explanation?: unknown };
        if (typeof data.explanation !== "string" || data.explanation.length === 0) {
          throw new Error("locked");
        }
        if (!cancelled) setFreeExplanation({ status: "ok", text: data.explanation });
      } catch {
        if (!cancelled) setFreeExplanation({ status: "locked" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [index, picked, checkState, freeExplanation.status, sessionItems]);

  // Session 11 — compteur de temps d'étude : le temps passé sur le quiz est
  // crédité à la sortie du lecteur (seules les visites > 1 s comptent).
  useEffect(
    () => () => {
      const elapsedMs = Date.now() - studyStartedAt.current;
      if (elapsedMs > 1000) useOptimus.getState().logStudyTime(elapsedMs);
    },
    [],
  );

  /*
   * LOT 2 — repère sonore de DÉBUT de session, émis une seule fois. Il ne
   * s'agit pas d'un son de navigation : le lecteur ne le rejoue pas à chaque
   * question. Les navigateurs qui bloquent l'audio avant interaction ignorent
   * simplement le cue (voir experience-feedback) ; le réglage « Sons » et le
   * bouton « Tester le son » restent la source de vérité.
   */
  const sessionStartCueSent = useRef(false);
  useEffect(() => {
    if (sessionStartCueSent.current) return;
    sessionStartCueSent.current = true;
    emitExperienceFeedback("start", preferences);
  }, [preferences]);

  /*
   * Oxford Signature — raccourcis clavier (desktop) :
   * · 1…n ou A/B/C/D : choisir la réponse correspondante ;
   * · Entrée / Espace / → : passer à la question suivante une fois la
   *   réponse révélée.
   * Les gardes existantes (answerLocked / advanceLocked / picked) rendent
   *   tout double déclenchement inoffensif : le second appel est un no-op.
   * Les frappes dans un champ de saisie (palette de commandes, signalement)
   *   sont ignorées pour ne jamais voler une saisie utilisateur.
   * NB : ce hook doit rester AVANT tout retour anticipé (rules-of-hooks) ;
   * il ne s'abonne que lorsqu'une question courante existe.
   */
  useEffect(() => {
    if (!item) return;
    function onKey(event: KeyboardEvent) {
      if (quotaBlocked) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (revealed) {
        if (event.key === "Enter" || event.key === " " || event.key === "ArrowRight") {
          event.preventDefault();
          next();
        }
        return;
      }
      if (!answerReady) return;
      const key = event.key.toLowerCase();
      let choiceIdx = -1;
      const digit = Number.parseInt(key, 10);
      if (!Number.isNaN(digit) && digit >= 1 && digit <= q.choices.length) {
        choiceIdx = digit - 1;
      } else if (/^[a-z]$/.test(key)) {
        const letterIdx = key.charCodeAt(0) - 97; /* a = 0 */
        if (letterIdx < q.choices.length) choiceIdx = letterIdx;
      }
      if (choiceIdx >= 0) {
        event.preventDefault();
        choose(choiceIdx);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (sessionItems.length === 0) {
    return <p className="text-sm text-muted">{t("quiz.empty")}</p>;
  }

  // Modèle freemium (chantier 2) — quota du jour atteint : on n'ouvre pas une
  // nouvelle session. Message sans frustration : la progression est conservée,
  // la dose revient demain, Pro est la montée en gamme (pas la sortie de
  // prison). docs/MODEL-FREEMIUM.md — invariants.
  if (quotaBlocked) {
    return (
      <div className="mx-auto max-w-lg py-8 text-center">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">
          Quota du jour
        </p>
        <h2 className="mt-2 font-display text-3xl font-medium tracking-tight">
          {Math.min(quota.used, quota.limit ?? quota.used)}/{quota.limit} questions
        </h2>
        <p className="mt-2 text-sm text-muted">
          Ta dose gratuite du jour est complète. Ta progression t'attend demain —
          rien n'est jamais perdu.
        </p>
        <div className="mt-6 rounded-[var(--radius-lg)] bg-card p-4 text-left shadow-[var(--shadow-border)]">
          <p className="text-sm text-fg">
            Envie d'aller plus loin aujourd'hui ? Pro débloque les 74 decks
            avancés et les explications détaillées.
          </p>
          <Link
            to="/pro"
            className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            Découvrir Pro
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>
        <Link
          to="/"
          className="mt-4 inline-flex min-h-11 items-center rounded-[var(--radius-sm)] text-sm text-muted underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Retour à l'accueil
        </Link>
      </div>
    );
  }

  if (done || !item) {
    const errors = sessionItems.length - correctCount;
    // Deck identifiable : « Réviser mes erreurs » reprend la révision ciblée du
    // module. Sinon, la page de révision globale reste le seul chemin honnête.
    const sessionDeckId = sessionItems[0]?.deckId;
    // Quitter par « prochaine étape » reste une FIN de session : on remet
    // d'abord le résultat à la route hôte (leçon validée, épreuve blanche
    // enregistrée), sinon le départ rapide perdrait la trace de la session.
    const finishSession = () =>
      onFinish({ correct: correctCount, total: sessionItems.length, maxCombo });
    return (
      <div
        className={cn(
          "mx-auto max-w-lg py-8 text-center",
          preferences.enhancedMotion && "optimus-session-complete",
        )}
      >
        {/* Lot 13 (M2) — célébration discrète : coche + chiffres RÉELS.
            `role="status"` annonce l'arrivée de l'écran ; la coche est
            décorative (`aria-hidden`), le texte porte l'information. */}
        <style>{CELEBRATION_CSS}</style>
        <div role="status" aria-live="polite">
          <span
            aria-hidden
            className="optimus-check-pop mx-auto flex size-14 items-center justify-center rounded-full bg-primary-soft ring-1 ring-primary/30"
          >
            <Check className="size-7 text-primary" />
          </span>
          <p className="mt-4 text-xs font-medium uppercase tracking-[0.16em] text-muted">
            {t("quiz.session")}
          </p>
          <h2 className="mt-1 font-display text-2xl font-medium tracking-tight">
            {t("quiz.celebrateTitle")}
          </h2>
          <p className="mt-2 font-mono text-3xl font-medium tabular-nums text-fg">
            {correctCount}/{sessionItems.length}
          </p>
          <p className="mt-2 text-sm text-muted">{t("quiz.summary", { max: maxCombo })}</p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            {sessionXp > 0 ? (
              <span className="rounded-full bg-primary-soft px-2.5 py-1 text-xs font-medium text-primary ring-1 ring-primary/25">
                {t("quiz.celebrateXp", { xp: sessionXp })}
              </span>
            ) : null}
            {streak > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-warn/10 px-2.5 py-1 text-xs font-medium text-warn ring-1 ring-warn/25">
                <Flame className="size-3.5 shrink-0" aria-hidden />
                {t("quiz.celebrateStreak", { days: streak })}
              </span>
            ) : null}
            {errors > 0 ? (
              <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-muted shadow-[var(--shadow-border)]">
                {t("quiz.errorsToReview", { count: errors })}
              </span>
            ) : null}
          </div>
        </div>

        <div className="mt-6 rounded-[var(--radius-lg)] bg-card p-4 text-left shadow-[var(--shadow-border)]">
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">
            {t("quiz.nextStep")}
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            {errors > 0 ? (
              sessionDeckId ? (
                <Link
                  to="/learn/$deckId"
                  params={{ deckId: sessionDeckId }}
                  search={{ lesson: 0, preview: false, mode: "revue" }}
                  onClick={finishSession}
                  className={buttonVariants({ variant: "default", className: "w-full sm:w-auto" })}
                >
                  <RotateCcw className="size-4" aria-hidden />
                  {t("quiz.reviewErrors")}
                </Link>
              ) : (
                <Link
                  to="/revue"
                  onClick={finishSession}
                  className={buttonVariants({ variant: "default", className: "w-full sm:w-auto" })}
                >
                  <RotateCcw className="size-4" aria-hidden />
                  {t("quiz.reviewErrors")}
                </Link>
              )
            ) : (
              <>
                <Link
                  to="/bibliotheque"
                  onClick={finishSession}
                  className={buttonVariants({ variant: "default", className: "w-full sm:w-auto" })}
                >
                  <BookOpen className="size-4" aria-hidden />
                  {t("quiz.readFiche")}
                </Link>
                <Link
                  to="/examen"
                  onClick={finishSession}
                  className={buttonVariants({ variant: "secondary", className: "w-full sm:w-auto" })}
                >
                  {t("quiz.mockExam")}
                </Link>
              </>
            )}
          </div>
        </div>

        <Button
          className="mt-6"
          onClick={() => {
            // MESURE-1 : une session terminée est l'unité d'engagement. Le
            // déclencheur est le clic sur « Terminer », jamais le rendu.
            track("session_completed", {
              surface: "qcm",
              count: sessionItems.length,
              minutes: Math.max(1, Math.round((Date.now() - studyStartedAt.current) / 60_000)),
            });
            onFinish({ correct: correctCount, total: sessionItems.length, maxCombo });
          }}
        >
          {finishLabel ?? t("quiz.finish")}
        </Button>
      </div>
    );
  }

  const q = item.question;
  const effectiveCorrect = q.correct !== undefined ? q.correct : remoteAnswer?.correctIndex;
  const ok = picked === effectiveCorrect;
  const explanation = q.correct !== undefined ? q.explanation : remoteAnswer?.explanation ?? "";
  const sources = q.correct !== undefined ? q.sources : remoteAnswer?.sources ?? [];
  const quotaUsed = quota.limit !== null ? Math.min(quota.used, quota.limit) : null;

  function applyResult(i: number, isOk: boolean) {
    const nextCombo = isOk ? combo + 1 : 0;
    setCombo(nextCombo);
    setMaxCombo((m) => Math.max(m, nextCombo));
    if (isOk) setCorrectCount((c) => c + 1);
    setSessionXp((total) => total + questionXp(item.question.difficulty, nextCombo, isOk));
    emitExperienceFeedback(isOk ? "correct" : "incorrect", preferences);
    onAnswer(item, isOk, nextCombo);
  }

  async function choose(i: number) {
    if (!answerReady || answerLocked.current || picked !== null) return;
    if (q.correct !== undefined) {
      // Decks gratuits : la grille n'est pas un secret, correction locale.
      answerLocked.current = true;
      setPicked(i);
      applyResult(i, i === q.correct);
      return;
    }
    // Pentest P2 — question premium sanitisée : le serveur corrige.
    answerLocked.current = true;
    setPicked(i);
    setCheckState("checking");
    try {
      const response = await fetchWithAuth("/api/quiz/answer", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          family: "decks",
          itemId: item.deckId ?? q.id,
          questionId: q.id,
          choice: i,
        }),
      });
      if (!response.ok) throw new Error(`http_${response.status}`);
      const data = (await response.json()) as {
        correctIndex?: unknown;
        explanation?: unknown;
        sources?: unknown;
      };
      if (typeof data.correctIndex !== "number") throw new Error("bad_payload");
      setRemoteAnswer({
        correctIndex: data.correctIndex,
        explanation: typeof data.explanation === "string" ? data.explanation : "",
        sources: Array.isArray(data.sources) ? (data.sources as Question["sources"]) : [],
      });
      setCheckState("idle");
      applyResult(i, i === data.correctIndex);
    } catch {
      // Échec réseau/serveur : ni faux ni juste, l'utilisateur peut réessayer.
      setCheckState("error");
      pendingChoice.current = i;
      setPicked(null);
      answerLocked.current = false;
    }
  }

  function retry() {
    const i = pendingChoice.current;
    if (i === null) return;
    pendingChoice.current = null;
    void choose(i);
  }

  function next() {
    if (advanceLocked.current) return;
    advanceLocked.current = true;
    answerLocked.current = true;
    setAnswerReady(false);
    if (index === sessionItems.length - 1) {
      emitExperienceFeedback("complete", preferences);
    }
    setPicked(null);
    setIndex((n) => n + 1);
    unlockTimer.current = setTimeout(() => {
      answerLocked.current = false;
      advanceLocked.current = false;
      setAnswerReady(true);
    }, QUESTION_ARM_DELAY_MS);
  }

  /*
   * Oxford Signature — raccourcis clavier (desktop) : déplacé avant les
   * retours anticipés (rules-of-hooks), voir le bloc dédié plus haut.
   */

  return (
    <div className={cn("mx-auto w-full", focusMode.focus ? "max-w-xl" : "max-w-lg")}>
      <div className="mb-5 flex items-center gap-3">
        <Progress
          value={((index + (revealed ? 1 : 0)) / sessionItems.length) * 100}
          ariaLabel={`Progression de la session — question ${index + 1} sur ${sessionItems.length}`}
        />
        {/*
         * A11Y-5 (WCAG 4.1.2) — plus d'`aria-label` sur un <span> générique
         * (inopérant sur du contenu non nommable) : le nom accessible passe par
         * du texte `sr-only` explicite, la version visuelle est `aria-hidden`.
         */}
        {combo >= 2 ? (
          <span
            className={cn(
              "inline-flex shrink-0 items-center gap-1 rounded-full bg-warn/10 px-2 py-1 font-mono text-xs font-medium text-warn shadow-[var(--shadow-border)] motion-reduce:animate-none",
              preferences.enhancedMotion && revealed && ok && "optimus-combo-pulse",
            )}
          >
            <Flame className="size-3.5" aria-hidden />
            <span className="sr-only">{t("quiz.comboAria", { count: combo })}</span>
            <span aria-hidden>x{combo}</span>
          </span>
        ) : null}
        {quota.limit !== null && quotaUsed !== null ? (
          <span className="shrink-0 rounded-full bg-secondary px-2 py-1 font-mono text-xs font-medium tabular-nums text-muted shadow-[var(--shadow-border)]">
            <span className="sr-only">
              {`Quota du jour : ${quotaUsed} sur ${quota.limit} questions gratuites`}
            </span>
            <span aria-hidden>
              {quotaUsed}/{quota.limit}
            </span>
          </span>
        ) : null}
        <span className="shrink-0 font-mono text-xs tabular-nums text-muted">
          <span className="sr-only">{`Question ${index + 1} sur ${sessionItems.length}`}</span>
          <span aria-hidden>
            {index + 1}/{sessionItems.length}
          </span>
        </span>
        <button
          type="button"
          onClick={focusMode.toggle}
          aria-pressed={focusMode.focus}
          aria-label={focusMode.focus ? t("quiz.exitFocus") : t("quiz.focus")}
          title={focusMode.focus ? t("quiz.exitFocus") : t("quiz.focus")}
          className={cn(
            "flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-muted transition-colors hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg active:scale-95 motion-reduce:transition-none motion-reduce:active:scale-100",
            focusMode.focus && "bg-primary-soft text-primary",
          )}
        >
          {focusMode.focus ? (
            <Minimize2 className="size-4" aria-hidden />
          ) : (
            <Maximize2 className="size-4" aria-hidden />
          )}
        </button>
      </div>
      {item.deckTitle ? (
        <p className="mb-2 text-xs font-medium uppercase tracking-[0.16em] text-muted">
          {item.deckTitle}
        </p>
      ) : null}
      <h2
        className={cn(
          "font-display text-2xl font-medium leading-snug tracking-tight text-fg",
          focusMode.focus && "text-3xl",
        )}
      >
        {q.prompt}
      </h2>
      <ul className="mt-6 space-y-2">
        {order.map((i) => {
          const choice = q.choices[i];
          const isCorrect = i === effectiveCorrect;
          const isPicked = i === picked;
          return (
            <li key={i}>
              <button
                type="button"
                disabled={revealed || checkState === "checking" || !answerReady}
                onClick={() => choose(i)}
                className={cn(
                  "flex min-h-14 w-full items-start gap-3 rounded-[var(--radius-lg)] px-4 py-3 text-left text-sm shadow-[var(--shadow-border)] transition-[background-color,color,transform,box-shadow] duration-150 disabled:cursor-default motion-reduce:transition-none motion-reduce:active:scale-100",
                  !revealed && "bg-card hover:bg-surface active:scale-[0.99]",
                  revealed && isCorrect && "bg-primary-soft text-fg",
                  revealed && isPicked && !isCorrect && "bg-danger/15 text-fg",
                  revealed && !isCorrect && !isPicked && "bg-card opacity-60",
                  preferences.enhancedMotion && revealed && isCorrect && "optimus-answer-correct",
                  preferences.enhancedMotion && revealed && isPicked && !isCorrect && "optimus-answer-incorrect",
                )}
              >
                {/* Oxford Signature — pastille circulaire : la lettre devient un
                    badge, plus lisible et plus « fini » qu'un simple texte mono. */}
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold",
                    revealed && isCorrect
                      ? "bg-primary-soft text-primary"
                      : revealed && isPicked
                        ? "bg-danger/15 text-danger"
                        : "bg-secondary text-muted",
                  )}
                >
                  {String.fromCharCode(65 + i)}
                </span>
                <span className="flex-1">{choice}</span>
                {revealed && isCorrect ? <Check className="size-4 text-primary" /> : null}
                {revealed && isPicked && !isCorrect ? <X className="size-4 text-danger" /> : null}
              </button>
            </li>
          );
        })}
      </ul>
      {/* A11Y-3 — l'attente de correction serveur est elle aussi annoncée. */}
      {checkState === "checking" ? (
        <div
          role="status"
          aria-live="polite"
          className="mt-5 rounded-[var(--radius-lg)] bg-card p-4 shadow-[var(--shadow-border)]"
        >
          <p className="text-sm font-medium text-muted">Vérification de la réponse…</p>
        </div>
      ) : null}
      {checkState === "error" ? (
        <div className="mt-5 rounded-[var(--radius-lg)] bg-card p-4 shadow-[var(--shadow-border)]">
          <p role="alert" className="text-sm font-medium text-danger">
            Impossible de vérifier la réponse (réseau ou session expirée).
          </p>
          <Button className="mt-4 w-full" onClick={retry}>
            Réessayer
          </Button>
        </div>
      ) : null}
      {revealed ? (
        <div
          ref={feedbackRef}
          /*
           * A11Y-3 — `role="status"` + `aria-live` annoncent le verdict
           * (juste/faux, combo, explication) ; `tabIndex={-1}` permet de
           * recevoir le focus par programme à la révélation (une fois par
           * question, voir l'effet dédié plus haut).
           */
          role="status"
          aria-live="polite"
          tabIndex={-1}
          className={cn(
            "mt-5 rounded-[var(--radius-lg)] bg-card p-4 shadow-[var(--shadow-border)]",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            preferences.enhancedMotion && "optimus-feedback-panel",
          )}
        >
          <p className={cn("text-sm font-medium", ok ? "text-primary" : "text-danger")}>
            {ok
              ? t("quiz.correct", { count: combo, xp: comboBonus(combo) })
              : t("quiz.incorrect")}
          </p>

          <div className="mt-4 flex items-center gap-2 border-t border-border/40 pt-4">

            <Lightbulb className="size-3.5 text-warn" aria-hidden />

            <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">
              {t("quiz.why")}
            </p>

          </div>

          {explanation ? (
            <p className="mt-2 text-sm leading-relaxed text-fg">{explanation}</p>
          ) : freeExplanation.status === "ok" ? (
            <p className="mt-2 text-sm leading-relaxed text-fg">{freeExplanation.text}</p>
          ) : freeExplanation.status === "loading" ? (
            <p role="status" aria-busy="true" className="mt-2 text-sm text-muted">
              Chargement de l'explication…
            </p>
          ) : (
            /* Modèle freemium — decks gratuits : l'explication est le
               différenciateur premium (chantier 1, docs/MODEL-FREEMIUM.md). */
            <div className="mt-2 rounded-[var(--radius-md)] bg-secondary p-3">
              <p className="text-sm text-muted">
                Explication disponible avec Pro : comprenez chaque réponse, pas seulement son score.
              </p>
              <Link
                to="/pro"
                className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
              >
                Découvrir Pro
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </div>
          )}
          <MedicalSources sources={sources} compact />
          <ReportContentError
            target={{
              contentType: "question",
              contentId: q.id,
              deckId: item.deckId,
              deckVersion: item.deckVersion,
              label: q.prompt,
            }}
            className="mt-2 w-full"
          />
          <Button className="mt-4 w-full" onClick={next}>
            {index === sessionItems.length - 1 ? t("quiz.results") : t("quiz.next")}
            <ArrowRight className="size-4" />
          </Button>
        </div>
      ) : null}
    </div>
  );
}

