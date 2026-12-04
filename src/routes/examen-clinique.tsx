import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpen,
  Brain,
  CheckCircle2,
  ChevronRight,
  Clock,
  Compass,
  HeartPulse,
  Info,
  ListChecks,
  Lock,
  RotateCcw,
  ShieldAlert,
  Wind,
  type LucideIcon,
} from "lucide-react";
import { Shell } from "@/components/shell";
import { ContentLocked } from "@/components/premium/content-locked";
import { buttonVariants } from "@/components/ui/button-variants";
import { track } from "@/lib/analytics/client";
import {
  awaitContentSessionIfLikely,
  getContentServerSnapshot,
  getContentSessionSnapshot,
  subscribeContentSession,
} from "@/lib/cloud/content-session";
import {
  LESSONS,
  SYSTEMS,
  getSystem,
  loadLesson,
  nextSystemLesson,
  previousLessonId,
  systemLessons,
  type LessonLoad,
} from "@/lib/examen-clinique/catalog";
import {
  bestScore,
  completedCount,
  getUnlockThreshold,
  isLessonComplete,
  isLessonUnlocked,
  isUnlockAllActive,
  markLessonComplete,
  setUnlockAll,
} from "@/lib/examen-clinique/progression";
import type {
  ContentBlock,
  Lesson,
  LessonChecklist,
  LessonMeta,
  SourceRef,
  System,
} from "@/lib/examen-clinique/types";

/**
 * EXAMEN CLINIQUE — méthode + parcours guidés par système.
 *
 * Une route plate, la leçon choisie via ?lesson= (et le système via ?system=),
 * une progression locale (localStorage) et un déblocage progressif à
 * l'intérieur de chaque système (leçon N ouverte quand N-1 atteint 80 %).
 *
 * Le verrou PREMIUM est SERVER-side : les leçons gratuites sont des actifs
 * publics (public/content/examen-clinique/*.json) ; les autres vivent dans
 * private/content/examen-clinique/ et ne sortent que contre un jeton de
 * contenu — sans licence, aucun octet de leçon n'arrive dans le navigateur,
 * la page affiche le bandeau ContentLocked.
 */
export const Route = createFileRoute("/examen-clinique")({
  validateSearch: (search: Record<string, unknown>): { lesson?: string; system?: string } => {
    const lesson = typeof search.lesson === "string" ? search.lesson : undefined;
    const system = typeof search.system === "string" && getSystem(search.system) ? search.system : undefined;
    return { lesson, system };
  },
  component: ExamenCliniquePage,
});

const SYSTEM_ICONS: Record<System, LucideIcon> = {
  FONDATIONS: Compass,
  NEURO: Brain,
  CARDIO: HeartPulse,
  RESPI: Wind,
  ABDO: Activity,
};

function ExamenCliniquePage() {
  const { lesson, system } = Route.useSearch();
  const [, setProgressTick] = useState(0);
  const bump = () => setProgressTick((t) => t + 1);
  const meta = lesson ? LESSONS.find((m) => m.id === lesson) : undefined;
  const systemMeta = system ? getSystem(system) : undefined;

  return (
    <Shell title="Examen clinique">
      <div className="mx-auto max-w-3xl" data-examen-clinique={lesson ?? system ?? "index"}>
        {meta ? (
          <LessonView meta={meta} onDone={bump} />
        ) : systemMeta ? (
          <SystemView system={systemMeta} onToggleUnlockAll={bump} />
        ) : (
          <ParcoursHome />
        )}
      </div>
    </Shell>
  );
}

// ── Accueil du parcours ─────────────────────────────────────────────────────

function ParcoursHome() {
  const completed = completedCount(LESSONS.map((lesson) => lesson.id));
  const total = LESSONS.length;
  const pct = total === 0 ? 0 : Math.round((completed / total) * 100);
  const method = getSystem("FONDATIONS");
  const methodLessons = systemLessons("FONDATIONS");
  const methodDone = completedCount(methodLessons.map((lesson) => lesson.id));
  const nextLesson = LESSONS.find((lesson) => !isLessonComplete(lesson.id)) ?? LESSONS[0];

  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-subtle">Parcours guidé</p>
      <h1 className="mt-1 font-display text-3xl font-medium">Examen clinique</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Un examen clinique ne s'improvise pas : il se déroule. Une méthode, quatre systèmes, des
        checklists de gestes et des stations ECOS pour arriver au lit du patient avec un plan clair
        et des mains propres.
      </p>

      <div className="optimus-card mt-5 p-5" data-examen-progress={completed}>
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm font-medium">Progression d'ensemble</p>
          <p className="text-sm text-muted">
            {completed} / {total} leçons
          </p>
        </div>
        <div
          className="mt-2 h-2 overflow-hidden rounded-full bg-secondary"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={completed}
          aria-label="Progression du parcours Examen clinique"
        >
          <div className="h-full rounded-full bg-primary" style={{ width: pct + "%" }} />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-subtle">{pct} % du parcours validé.</p>
          <Link
            to="/examen-clinique"
            search={{ lesson: nextLesson.id }}
            className={buttonVariants({ size: "sm", className: "gap-1.5" })}
          >
            {completed === 0 ? "Commencer" : "Reprendre"}
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      </div>

      {method ? (
        <Link
          to="/examen-clinique"
          search={{ system: method.id }}
          className="optimus-card mt-4 flex items-start gap-4 p-5"
          data-examen-featured="FONDATIONS"
        >
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
            <Compass className="size-5" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">
              Méthode · gratuite
            </span>
            <span className="mt-1 block font-display text-xl font-medium">Avant la technique, la méthode</span>
            <span className="mt-1 block text-sm leading-relaxed text-muted">
              {method.promise} {methodDone}/{methodLessons.length} validées.
            </span>
            <span className="mt-3 flex items-center gap-2 text-sm font-medium text-primary">
              Ouvrir la méthode <ChevronRight className="size-4" aria-hidden />
            </span>
          </span>
        </Link>
      ) : null}

      <div className="mt-6 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-xl font-medium">Les systèmes</h2>
        <p className="text-xs text-subtle">Chaque système se termine par une station ECOS</p>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2" data-examen-systems>
        {SYSTEMS.filter((system) => system.id !== "FONDATIONS").map((system) => {
          const lessons = systemLessons(system.id);
          const done = completedCount(lessons.map((lesson) => lesson.id));
          const systemPct = lessons.length === 0 ? 0 : Math.round((done / lessons.length) * 100);
          const Icon = SYSTEM_ICONS[system.id];
          return (
            <Link
              key={system.id}
              to="/examen-clinique"
              search={{ system: system.id }}
              className="optimus-card flex flex-col p-4"
              data-examen-system={system.id}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="flex size-9 items-center justify-center rounded-full bg-primary-soft text-primary">
                  <Icon className="size-4.5" aria-hidden />
                </span>
                <span className="text-[11px] text-subtle">{lessons.length} leçons</span>
              </span>
              <span className="mt-3 font-display text-lg font-medium">{system.title}</span>
              <span className="mt-0.5 text-xs text-subtle">{system.subtitle}</span>
              <span className="mt-3 h-1.5 overflow-hidden rounded-full bg-secondary">
                <span className="block h-full rounded-full bg-primary" style={{ width: systemPct + "%" }} />
              </span>
              <span className="mt-2 text-[11px] text-subtle">
                {done}/{lessons.length} validées · {system.estimatedMin} min
              </span>
            </Link>
          );
        })}
      </div>

      <section className="mt-8">
        <h2 className="font-display text-xl font-medium">Comment travailler</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <MethodStep
            icon={BookOpen}
            title="1. Lire"
            text="Une leçon = un ordre de gestes et un vocabulaire. 10 à 15 minutes, sans survol."
          />
          <MethodStep
            icon={ListChecks}
            title="2. Répéter à blanc"
            text="Checklist fermée : refaites la station sans regarder, cochez ce qui est réellement fait."
          />
          <MethodStep
            icon={Award}
            title="3. Valider"
            text="Quiz à 80 % pour ouvrir la leçon suivante. Une station ECOS se rejoue jusqu'à être fluide."
          />
        </div>
      </section>

      <section className="mt-8 rounded-[var(--radius-lg)] border border-border bg-card/40 p-4 text-xs leading-relaxed text-muted">
        <p className="flex items-start gap-2">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            Contenu pédagogique fondé sur <strong>Talley &amp; O'Connor, Examen clinique et sémiologie :
            l'essentiel</strong> (Elsevier Masson, 2017) et les recommandations OMS. Relecture médicale
            en cours : la technique doit être supervisée avant toute pratique en autonomie.
          </span>
        </p>
      </section>
    </div>
  );
}

function MethodStep({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <div className="optimus-card p-4">
      <Icon className="size-4 text-primary" aria-hidden />
      <p className="mt-2 text-sm font-semibold">{title}</p>
      <p className="mt-1 text-xs leading-relaxed text-muted">{text}</p>
    </div>
  );
}

// ── Page d'un système ───────────────────────────────────────────────────────

function SystemView({
  system,
  onToggleUnlockAll,
}: {
  system: NonNullable<ReturnType<typeof getSystem>>;
  onToggleUnlockAll: () => void;
}) {
  const [unlockAll, setUnlockAllState] = useState(false);
  useEffect(() => {
    setUnlockAllState(isUnlockAllActive());
  }, []);

  const lessons = systemLessons(system.id);
  const doneCount = completedCount(lessons.map((lesson) => lesson.id));
  const pct = lessons.length === 0 ? 0 : Math.round((doneCount / lessons.length) * 100);
  const Icon = SYSTEM_ICONS[system.id];

  return (
    <div>
      <Link to="/examen-clinique" search={{ system: undefined }} className="text-sm text-muted">
        ← Tous les parcours
      </Link>

      <div className="mt-4 flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
          <Icon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-subtle">
            {system.tag} · {lessons.length} leçons
          </p>
          <h1 className="mt-0.5 font-display text-3xl font-medium">{system.title}</h1>
          <p className="mt-1 text-sm text-muted">{system.subtitle}</p>
        </div>
      </div>

      <p className="mt-4 text-sm leading-relaxed text-muted">{system.description}</p>

      <div className="optimus-card mt-4 p-5" data-examen-progress={doneCount}>
        <p className="text-sm font-medium">Objectif du parcours</p>
        <p className="mt-1 text-sm leading-relaxed text-muted">{system.objective}</p>
        <div className="mt-4 flex items-baseline justify-between gap-3">
          <p className="text-xs text-subtle">Progression</p>
          <p className="text-xs text-muted">
            {doneCount} / {lessons.length}
          </p>
        </div>
        <div
          className="mt-1.5 h-2 overflow-hidden rounded-full bg-secondary"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={lessons.length}
          aria-valuenow={doneCount}
          aria-label={"Progression " + system.title}
        >
          <div className="h-full rounded-full bg-primary" style={{ width: pct + "%" }} />
        </div>
        <p className="mt-2 text-xs text-subtle">
          La leçon suivante s'ouvre quand la précédente est validée à au moins {getUnlockThreshold()} %.
        </p>
      </div>

      <ul className="mt-4 space-y-2">
        {lessons.map((meta) => {
          const progressLocked = !isLessonUnlocked(meta.order, previousLessonId(meta.system, meta.order));
          const done = isLessonComplete(meta.id);
          const badge = meta.isFree
            ? meta.kind === "ecos"
              ? "Station ECOS · Gratuite"
              : "Gratuite"
            : meta.kind === "ecos"
              ? "Station ECOS · Premium"
              : "Premium";
          if (progressLocked) {
            return (
              <li
                key={meta.id}
                className="optimus-card flex items-center gap-3 p-4 opacity-60"
                data-examen-row={meta.id}
                data-locked="progress"
              >
                <Lock className="size-5 shrink-0 text-subtle" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    {meta.order}. {meta.title}
                  </p>
                  <p className="mt-0.5 text-xs text-subtle">
                    {meta.durationMin} min · {badge}
                  </p>
                </div>
                <span className="text-xs text-subtle">Validez la leçon {meta.order - 1} d'abord</span>
              </li>
            );
          }
          return (
            <li key={meta.id} data-examen-row={meta.id} data-locked="false">
              <Link
                to="/examen-clinique"
                search={{ lesson: meta.id }}
                className="optimus-card flex items-center gap-3 p-4"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    {meta.order}. {meta.title}
                  </p>
                  <p className="mt-0.5 text-xs text-subtle">
                    {meta.durationMin} min · {badge}
                    {done ? " · validée " + bestScore(meta.id) + " %" : ""}
                  </p>
                </div>
                {done ? (
                  <CheckCircle2 className="size-5 shrink-0" style={{ color: "#059669" }} aria-hidden />
                ) : (
                  <ChevronRight className="size-5 shrink-0 text-subtle" aria-hidden />
                )}
              </Link>
            </li>
          );
        })}
      </ul>

      <p className="mt-6 text-[11px] leading-relaxed text-subtle">
        Parcours fondé sur Talley &amp; O'Connor, Examen clinique et sémiologie : l'essentiel
        (Elsevier Masson, 2017) et les recommandations OMS. Contenu pédagogique en relecture
        médicale.
      </p>

      <div className="mt-4 text-center">
        <button
          type="button"
          className="px-4 py-2 text-xs text-subtle underline underline-offset-4"
          data-examen-unlock-all={unlockAll}
          onClick={() => {
            const next = !unlockAll;
            setUnlockAll(next);
            setUnlockAllState(next);
            onToggleUnlockAll();
          }}
        >
          {unlockAll
            ? "Restreindre le parcours (revenir au déblocage progressif)"
            : "Déverrouiller tout le parcours (démo, formation)"}
        </button>
      </div>
    </div>
  );
}

// ── Lecture d'une leçon ─────────────────────────────────────────────────────

type LessonState = { status: "loading" } | LessonLoad;

function LessonView({ meta, onDone }: { meta: LessonMeta; onDone: () => void }) {
  const contentSession = useSyncExternalStore(
    subscribeContentSession,
    getContentSessionSnapshot,
    getContentServerSnapshot,
  );
  const [state, setState] = useState<LessonState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    void (async () => {
      await awaitContentSessionIfLikely();
      if (cancelled) return;
      try {
        const loaded = await loadLesson(meta.id);
        if (cancelled) return;
        setState(loaded);
        if (loaded.status === "ok") track("first_content_viewed", { surface: "examen-clinique" });
      } catch {
        if (!cancelled) setState({ status: "missing" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [meta.id, contentSession.generation]);

  return (
    <div>
      <Link
        to="/examen-clinique"
        search={{ system: meta.system }}
        className="text-sm text-muted"
      >
        ← Retour au parcours {getSystem(meta.system)?.title ?? ""}
      </Link>

      {state.status === "loading" ? (
        <div className="optimus-card mt-4 h-40 animate-pulse p-5" aria-busy="true" data-examen-lesson="loading" />
      ) : state.status === "locked" ? (
        <div className="mt-4" data-examen-lesson="locked">
          <ContentLocked />
        </div>
      ) : state.status === "missing" ? (
        <div className="optimus-card mt-4 p-6 text-center" data-examen-lesson="missing">
          <p className="font-display text-lg">Leçon en préparation</p>
          <p className="mt-2 text-sm text-muted">Cette leçon n'est pas encore publiée.</p>
        </div>
      ) : (
        <LessonReader key={state.data.id} lesson={state.data} meta={meta} onDone={onDone} />
      )}
    </div>
  );
}

/** Rendu de la leçon : objectifs, contenu, checklist, pièges, points clés, quiz, sources. */
function LessonReader({ lesson, meta, onDone }: { lesson: Lesson; meta: LessonMeta; onDone: () => void }) {
  const [answers, setAnswers] = useState<(number | null)[]>(() => lesson.checkQuiz.map(() => null));
  const [submitted, setSubmitted] = useState(false);
  const [scoreSaved, setScoreSaved] = useState<number | null>(null);

  const total = lesson.checkQuiz.length;
  const correctCount = lesson.checkQuiz.reduce(
    (acc, q, i) => acc + (answers[i] === q.correct ? 1 : 0),
    0,
  );
  const allAnswered = answers.every((a) => a !== null);
  const passLine = lesson.isExam ? (lesson.passThreshold ?? 80) : getUnlockThreshold();
  const next = nextSystemLesson(meta);
  const nextUnlocked = next ? isLessonUnlocked(next.order, meta.id) : false;
  const kindLabel =
    meta.kind === "ecos" ? "Station ECOS" : meta.kind === "fondation" ? "Fondation" : "Technique";

  function submit() {
    if (!allAnswered || submitted) return;
    const score = total === 0 ? 100 : Math.round((correctCount / total) * 100);
    markLessonComplete(lesson.id, score);
    setScoreSaved(score);
    setSubmitted(true);
    onDone();
  }

  return (
    <article className="mt-4" data-examen-lesson="ok">
      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-subtle">
        {getSystem(lesson.system)?.title ?? lesson.system} · {kindLabel} · {lesson.durationMin} min
      </p>
      <h1 className="mt-1 font-display text-2xl font-medium">{lesson.title}</h1>

      <div className="optimus-card mt-4 p-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">Objectifs</p>
        <ul className="mt-2 space-y-1">
          {lesson.objectives.map((objective, i) => (
            <li key={i} className="text-sm leading-relaxed">
              · {objective}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-4 space-y-4">
        {lesson.content.map((block, i) => (
          <ContentBlockView key={i} block={block} />
        ))}
      </div>

      {lesson.checklist ? <ChecklistView lessonId={lesson.id} checklist={lesson.checklist} /> : null}

      {lesson.commonErrors && lesson.commonErrors.length > 0 ? (
        <section className="mt-4 rounded-[var(--radius-lg)] border-l-4 border-amber-500 bg-amber-500/10 p-4" data-examen-errors>
          <p className="flex items-center gap-2 text-sm font-semibold text-amber-700 dark:text-amber-400">
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
            Les erreurs qui coûtent des points
          </p>
          <ul className="mt-2 ml-5 list-disc space-y-1">
            {lesson.commonErrors.map((error, i) => (
              <li key={i} className="text-sm leading-relaxed">
                <Emphasis text={error} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="optimus-card mt-6 p-5" data-examen-key-points>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">À retenir</p>
        <ul className="mt-3 space-y-2">
          {lesson.keyPoints.map((point, i) => (
            <li key={i} className="flex items-start gap-2 text-sm leading-relaxed">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              <span>
                <Emphasis text={point} />
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-6">
        <h2 className="font-display text-xl font-medium">Quiz de contrôle</h2>
        <p className="mt-1 text-sm text-muted">
          {total} question{total > 1 ? "s" : ""}. Il faut au moins {passLine} % pour valider.
        </p>
        <div className="mt-3 space-y-3">
          {lesson.checkQuiz.map((q, qi) => (
            <div key={qi} className="optimus-card p-4" data-examen-q={qi}>
              <p className="text-sm font-medium">
                {qi + 1}. {q.question}
              </p>
              <div className="mt-2 space-y-1">
                {q.choices.map((choice, ci) => {
                  const selected = answers[qi] === ci;
                  const style = submitted
                    ? ci === q.correct
                      ? ({ color: "#059669", fontWeight: 600 } as const)
                      : selected
                        ? ({ color: "#dc2626" } as const)
                        : undefined
                    : undefined;
                  return (
                    <label
                      key={ci}
                      className="flex items-start gap-2 text-sm"
                      style={{ opacity: submitted && !selected && ci !== q.correct ? 0.6 : 1 }}
                    >
                      <input
                        type="radio"
                        className="mt-1"
                        checked={selected}
                        disabled={submitted}
                        name={"examen-clinique-q-" + qi}
                        onChange={() => setAnswers((prev) => prev.map((v, i) => (i === qi ? ci : v)))}
                      />
                      <span style={style}>{choice}</span>
                    </label>
                  );
                })}
              </div>
              {submitted ? <p className="mt-2 text-xs text-muted">{q.explanation}</p> : null}
            </div>
          ))}
        </div>
        <div className="mt-4">
          {!submitted ? (
            <button
              type="button"
              onClick={submit}
              disabled={!allAnswered}
              className={buttonVariants({ size: "lg", className: "w-full" })}
              data-examen-submit
            >
              Valider mes réponses
            </button>
          ) : (
            <div className="optimus-card p-4 text-center" data-examen-score={scoreSaved ?? 0}>
              <p className="font-display text-2xl">{scoreSaved ?? 0} %</p>
              <p className="mt-1 text-sm text-muted">
                {(scoreSaved ?? 0) >= passLine
                  ? "Validé — la suite du parcours est ouverte."
                  : "Seuil non atteint — refaites le quiz pour progresser."}
              </p>
            </div>
          )}
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <Link
              to="/examen-clinique"
              search={{ system: lesson.system }}
              className="text-center text-sm text-muted underline underline-offset-4"
            >
              Retour au parcours
            </Link>
            {next ? (
              nextUnlocked ? (
                <Link
                  to="/examen-clinique"
                  search={{ lesson: next.id }}
                  className={buttonVariants({ size: "sm", className: "justify-center gap-1.5" })}
                >
                  Leçon {next.order} : {next.title}
                  <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              ) : (
                <p className="text-center text-xs text-subtle">
                  Validez le quiz pour ouvrir la leçon {next.order}.
                </p>
              )
            ) : (
              <Link
                to="/examen-clinique"
                search={{ system: undefined }}
                className="text-center text-sm font-medium text-primary underline underline-offset-4"
              >
                Choisir un autre système
              </Link>
            )}
          </div>
        </div>
      </div>

      {lesson.sources && lesson.sources.length > 0 ? (
        <SourcesView sources={lesson.sources} />
      ) : (
        <p className="mt-8 border-t border-border pt-4 text-xs leading-relaxed text-muted">
          Référence du parcours : <strong>Talley &amp; O'Connor, Examen clinique et sémiologie :
          l'essentiel</strong> (Elsevier Masson, 2017) et les recommandations OMS.
        </p>
      )}

      <p className="mt-6 border-t border-border pt-3 text-[11px] leading-relaxed text-subtle">
        {lesson.disclaimer ??
          "Contenu pédagogique. La technique doit être supervisée avant d'être pratiquée en autonomie."}
      </p>
    </article>
  );
}

// ── Checklist d'entraînement ────────────────────────────────────────────────

function ChecklistView({ lessonId, checklist }: { lessonId: string; checklist: LessonChecklist }) {
  const [checked, setChecked] = useState<boolean[]>(() => checklist.items.map(() => false));
  const done = checked.filter(Boolean).length;
  const total = checklist.items.length;
  const criticalMissing = checklist.items.filter((item, index) => item.critical && !checked[index]).length;
  const allDone = done === total;

  return (
    <section className="optimus-card mt-6 p-5" data-examen-checklist data-checklist-lesson={lessonId}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">Checklist du geste</p>
          <h2 className="mt-1 font-display text-lg font-medium">{checklist.title}</h2>
        </div>
        {checklist.durationMin ? (
          <span className="flex items-center gap-1 text-xs text-subtle">
            <Clock className="size-3.5" aria-hidden />
            {checklist.durationMin} min
          </span>
        ) : null}
      </div>
      {checklist.instruction ? <p className="mt-2 text-sm leading-relaxed text-muted">{checklist.instruction}</p> : null}

      <div className="mt-3 flex items-baseline justify-between gap-3">
        <p className="text-xs text-subtle">
          {done} / {total} gestes cochés
        </p>
        <p className="text-xs text-subtle">
          {criticalMissing === 0 ? "Tous les gestes critiques sont faits" : criticalMissing + " geste(s) critique(s) manquant(s)"}
        </p>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary">
        <div className="h-full rounded-full bg-primary" style={{ width: Math.round((done / total) * 100) + "%" }} />
      </div>

      <ul className="mt-4 space-y-2">
        {checklist.items.map((item, index) => (
          <li key={index}>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-md)] p-1.5 hover:bg-secondary/40">
              <input
                type="checkbox"
                className="mt-0.5 size-4 shrink-0"
                checked={checked[index] ?? false}
                onChange={() =>
                  setChecked((prev) => prev.map((value, i) => (i === index ? !value : value)))
                }
              />
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-1.5 text-sm">
                  {item.label}
                  {item.critical ? (
                    <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                      Critique
                    </span>
                  ) : null}
                </span>
                {item.detail ? <span className="mt-0.5 block text-xs leading-relaxed text-muted">{item.detail}</span> : null}
              </span>
            </label>
          </li>
        ))}
      </ul>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs" style={{ color: allDone ? "#059669" : undefined }}>
          {allDone
            ? "Checklist complète : rejouez-la une fois sans regarder pour ancrer le geste."
            : "Cochez uniquement ce que vous avez réellement fait, sans relire la leçon."}
        </p>
        <button
          type="button"
          className="inline-flex items-center gap-1 text-xs text-subtle underline underline-offset-4"
          onClick={() => setChecked(checklist.items.map(() => false))}
        >
          <RotateCcw className="size-3" aria-hidden />
          Recommencer
        </button>
      </div>
    </section>
  );
}

function SourcesView({ sources }: { sources: SourceRef[] }) {
  return (
    <section className="mt-8 border-t border-border pt-4" data-examen-sources>
      <h2 className="font-display text-sm font-medium">Sources et méthode</h2>
      <ul className="mt-2 space-y-2">
        {sources.map((source, i) => (
          <li key={i} className="text-xs leading-relaxed text-muted">
            <span className="font-medium text-fg">{source.title}</span> — {source.citation}
            {source.url ? (
              <>
                {" "}
                <a
                  href={source.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary underline underline-offset-2"
                >
                  Consulter
                </a>
              </>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Rendu des gras simples (**mot**) ; le reste est affiché tel quel. */
function Emphasis({ text }: { text: string }) {
  const parts = text.split("**");
  return (
    <>
      {parts.map((part, i) => (i % 2 === 1 ? <strong key={i}>{part}</strong> : part))}
    </>
  );
}

/** Texte découpé en paragraphes aérés sur les lignes vides. */
function Paragraphs({ text }: { text: string }) {
  const paragraphs = text.split("\n\n").filter((p) => p.trim().length > 0);
  return (
    <div className="space-y-3">
      {paragraphs.map((paragraph, i) => (
        <p key={i} className="text-sm leading-relaxed">
          <Emphasis text={paragraph.replace(/\n/g, " ")} />
        </p>
      ))}
    </div>
  );
}

function CalloutIcon({ tone }: { tone: "info" | "warning" | "danger" | "success" }) {
  if (tone === "danger") return <ShieldAlert className="size-4 shrink-0" aria-hidden />;
  if (tone === "warning") return <AlertTriangle className="size-4 shrink-0" aria-hidden />;
  if (tone === "success") return <CheckCircle2 className="size-4 shrink-0" aria-hidden />;
  return <Info className="size-4 shrink-0" aria-hidden />;
}

function ContentBlockView({ block }: { block: ContentBlock }) {
  if (block.type === "text") {
    return <Paragraphs text={block.markdown} />;
  }
  if (block.type === "steps") {
    return (
      <div className="grid gap-2 sm:grid-cols-2" data-examen-steps>
        {block.items.map((item, i) => (
          <div key={i} className="optimus-card p-4">
            <div className="flex items-center gap-2">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-soft font-display text-sm font-semibold text-primary">
                {item.n}
              </span>
              <p className="text-sm font-semibold">{item.title}</p>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              <Emphasis text={item.text} />
            </p>
          </div>
        ))}
      </div>
    );
  }
  if (block.type === "callout") {
    const colors: Record<string, string> = {
      info: "#2563eb",
      success: "#059669",
      warning: "#d97706",
      danger: "#dc2626",
    };
    const color = colors[block.tone] ?? "#2563eb";
    return (
      <div
        className="rounded-[var(--radius-lg)] p-4"
        style={{ backgroundColor: color + "14", borderLeft: "4px solid " + color }}
        data-examen-callout={block.tone}
      >
        {block.title ? (
          <p className="flex items-center gap-2 text-sm font-semibold" style={{ color }}>
            <CalloutIcon tone={block.tone} />
            {block.title}
          </p>
        ) : null}
        <p className="text-sm leading-relaxed">
          <Emphasis text={block.markdown} />
        </p>
      </div>
    );
  }
  if (block.type === "list") {
    const items = block.items.map((item, i) => (
      <li key={i} className="text-sm leading-relaxed">
        <Emphasis text={item} />
      </li>
    ));
    return block.ordered ? (
      <ol className="ml-5 list-decimal space-y-1">{items}</ol>
    ) : (
      <ul className="ml-5 list-disc space-y-1">{items}</ul>
    );
  }
  if (block.type === "table") {
    return (
      <div className="overflow-x-auto">
        <table className="w-full min-w-[34rem] text-sm">
          <thead>
            <tr>
              {block.headers.map((header, i) => (
                <th key={i} className="border-b p-2 text-left font-semibold">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, ri) => (
              <tr key={ri}>
                {row.map((cell, ci) => (
                  <td key={ci} className="border-b p-2 align-top">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <figure>
      <img src={block.src} alt={block.alt ?? ""} className="w-full rounded-[var(--radius-lg)]" loading="lazy" />
      {block.caption ? <figcaption className="mt-1 text-xs text-subtle">{block.caption}</figcaption> : null}
    </figure>
  );
}
