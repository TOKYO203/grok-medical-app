import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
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
import { useI18n } from "@/i18n";
import type { MessageKey } from "@/i18n/messages/fr";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";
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

/** Libellé court d'onglet — le titre complet reste dans l'en-tête du panneau. */
const SYSTEM_TAB_LABEL: Record<System, Extract<MessageKey, `examenClinique.tab.${string}`>> = {
  FONDATIONS: "examenClinique.tab.method",
  NEURO: "examenClinique.tab.neuro",
  CARDIO: "examenClinique.tab.cardio",
  RESPI: "examenClinique.tab.respi",
  ABDO: "examenClinique.tab.abdo",
};

const SYSTEM_PANEL_ID = "examen-system-panel";

/**
 * Barre d'onglets horizontale et scrollable (AXE 2) : un onglet par système,
 * « La méthode » en tête. Elle pilote `?system=` par la même route plate, donc
 * aucun changement d'URL profonde : `?system=NEURO` continue d'ouvrir Neuro.
 * Clavier : ← →, Début et Fin déplacent la sélection ET le focus.
 */
function SystemTabs({ active }: { active: System }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const refs = useRef<Partial<Record<System, HTMLButtonElement | null>>>({});
  const ids = SYSTEMS.map((system) => system.id);

  const select = (id: System) => {
    void navigate({ to: "/examen-clinique", search: { system: id } });
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const index = ids.indexOf(active);
    let next: System | undefined;
    if (event.key === "ArrowRight") next = ids[(index + 1) % ids.length];
    else if (event.key === "ArrowLeft") next = ids[(index - 1 + ids.length) % ids.length];
    else if (event.key === "Home") next = ids[0];
    else if (event.key === "End") next = ids[ids.length - 1];
    if (!next) return;
    event.preventDefault();
    select(next);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={t("examenClinique.tabsAria")}
      aria-orientation="horizontal"
      id="examen-tabs"
      onKeyDown={onKeyDown}
      className="mt-6 flex scroll-mt-24 scroll-px-3 gap-1 overflow-x-auto rounded-[var(--radius-lg)] bg-secondary p-1 shadow-[var(--shadow-border)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {SYSTEMS.map((system) => {
        const activeTab = system.id === active;
        const Icon = SYSTEM_ICONS[system.id];
        const lessonCount = systemLessons(system.id).length;
        return (
          <button
            key={system.id}
            ref={(node) => {
              refs.current[system.id] = node;
            }}
            type="button"
            role="tab"
            id={`examen-tab-${system.id}`}
            aria-selected={activeTab}
            aria-controls={SYSTEM_PANEL_ID}
            tabIndex={activeTab ? 0 : -1}
            onClick={() => select(system.id)}
            className={cn(
              "flex min-h-11 shrink-0 flex-col items-start justify-center gap-0.5 rounded-[var(--radius-md)] px-3 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg",
              activeTab
                ? "bg-card text-fg shadow-[var(--shadow-border)]"
                : "text-muted hover:text-fg",
            )}
          >
            <span className="flex items-center gap-1.5 whitespace-nowrap text-xs font-medium">
              <Icon
                className={cn("size-3.5 shrink-0", activeTab && "text-primary")}
                aria-hidden
              />
              {t(SYSTEM_TAB_LABEL[system.id])}
            </span>
            <span className="whitespace-nowrap text-xs tabular-nums text-subtle">
              {t("examenClinique.lessonCount", { count: lessonCount })}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function ExamenCliniquePage() {
  const { t } = useI18n();
  const { lesson, system } = Route.useSearch();
  const [, setProgressTick] = useState(0);
  const bump = () => setProgressTick((t) => t + 1);
  const meta = lesson ? LESSONS.find((m) => m.id === lesson) : undefined;
  const systemMeta = system ? getSystem(system) : undefined;
  /*
   * AXE 2 — la grille de cartes devient une barre d'onglets : un onglet par
   * système, « La méthode » en tête. L'onglet actif pilote `?system=` sur la
   * même route plate (les liens profonds existants continuent de marcher) ;
   * sans paramètre, la méthode — entrée gratuite du parcours — est active.
   */
  const activeSystem = systemMeta ?? SYSTEMS[0];
  /*
   * Changer d'onglet remplace tout le panneau : on ramène la barre d'onglets en
   * haut de l'écran au lieu de laisser la vue au milieu d'une liste de leçons.
   */
  const lastSystemId = useRef<System | undefined>(activeSystem?.id);
  useEffect(() => {
    if (lastSystemId.current === activeSystem?.id) return;
    lastSystemId.current = activeSystem?.id;
    document.getElementById("examen-tabs")?.scrollIntoView({
      behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
      block: "start",
    });
  }, [activeSystem?.id]);

  return (
    <Shell title={t("examenClinique.title")}>
      {/* Repère de contenu principal : la page n'utilise pas le composant `Page`. */}
      <main id="main-content" tabIndex={-1} className="outline-none">
        {/*
         * Même gouttière que `Page` (px-5 / md:px-10, py-6 / md:py-10) : la
         * colonne `max-w-3xl` reste centrée, mais le contenu ne touche plus le
         * bord de l'écran. La vue leçon (`?lesson=`) hérite de cette même
         * enveloppe.
         */}
        <div
          className="mx-auto max-w-3xl px-5 py-6 md:px-10 md:py-10"
          data-examen-clinique={lesson ?? system ?? "index"}
        >
          {meta ? (
            <LessonView meta={meta} onDone={bump} />
          ) : activeSystem ? (
            <>
              <ParcoursOverview />
              <SystemTabs active={activeSystem.id} />
              <div
                role="tabpanel"
                id={SYSTEM_PANEL_ID}
                aria-labelledby={`examen-tab-${activeSystem.id}`}
                tabIndex={0}
                className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <SystemView system={activeSystem} onToggleUnlockAll={bump} />
              </div>
              <MethodGuidance />
            </>
          ) : (
            <ParcoursOverview />
          )}
        </div>
      </main>
    </Shell>
  );
}

// ── En-tête du parcours (au-dessus des onglets) ─────────────────────────────

function ParcoursOverview() {
  const { t } = useI18n();
  const completed = completedCount(LESSONS.map((lesson) => lesson.id));
  const total = LESSONS.length;
  const pct = total === 0 ? 0 : Math.round((completed / total) * 100);
  const nextLesson = LESSONS.find((lesson) => !isLessonComplete(lesson.id)) ?? LESSONS[0];

  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-subtle">
        {t("examenClinique.kicker")}
      </p>
      <h1 className="mt-1 font-display text-3xl font-medium">{t("examenClinique.title")}</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">{t("examenClinique.intro")}</p>

      <div className="optimus-card mt-5 p-5" data-examen-progress={completed}>
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm font-medium">{t("examenClinique.overviewProgress")}</p>
          <p className="text-sm text-muted">
            {t("examenClinique.overviewLessons", { completed, total })}
          </p>
        </div>
        <div
          className="mt-2 h-2 overflow-hidden rounded-full bg-secondary"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={completed}
          aria-label={t("examenClinique.overviewProgressAria")}
        >
          <div className="h-full rounded-full bg-primary" style={{ width: pct + "%" }} />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-subtle">
            {t("examenClinique.overviewPct", { pct })}
          </p>
          <Link
            to="/examen-clinique"
            search={{ lesson: nextLesson.id }}
            className={buttonVariants({ size: "sm", className: "min-h-11 gap-1.5" })}
          >
            {completed === 0 ? t("examenClinique.start") : t("examenClinique.resume")}
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      </div>
    </div>
  );
}

// ── Repères de méthode (sous le panneau du système) ─────────────────────────

function MethodGuidance() {
  const { t } = useI18n();
  return (
    <>
      <section className="mt-8">
        <h2 className="font-display text-xl font-medium">{t("examenClinique.method.title")}</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <MethodStep
            icon={BookOpen}
            title={t("examenClinique.method.readTitle")}
            text={t("examenClinique.method.readText")}
          />
          <MethodStep
            icon={ListChecks}
            title={t("examenClinique.method.repeatTitle")}
            text={t("examenClinique.method.repeatText")}
          />
          <MethodStep
            icon={Award}
            title={t("examenClinique.method.validateTitle")}
            text={t("examenClinique.method.validateText")}
          />
        </div>
      </section>

      <section className="mt-8 rounded-[var(--radius-lg)] border border-border bg-card/40 p-4 text-xs leading-relaxed text-muted">
        <p className="flex items-start gap-2">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            {t("examenClinique.method.sourcePrefix")}
            <strong>{t("examenClinique.source.title")}</strong>
            {t("examenClinique.method.sourceSuffix")}
          </span>
        </p>
      </section>
    </>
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
  const { t } = useI18n();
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
      <div className="mt-6 flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
          <Icon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-subtle">
            {t("examenClinique.system.tagAndLessons", { tag: system.tag, count: lessons.length })}
          </p>
          <h2 className="mt-0.5 font-display text-3xl font-medium">{system.title}</h2>
          <p className="mt-1 text-sm text-muted">{system.subtitle}</p>
        </div>
      </div>

      <p className="mt-4 text-sm leading-relaxed text-muted">{system.description}</p>

      <div className="optimus-card mt-4 p-5" data-examen-progress={doneCount}>
        <p className="text-sm font-medium">{t("examenClinique.system.objective")}</p>
        <p className="mt-1 text-sm leading-relaxed text-muted">{system.objective}</p>
        <div className="mt-4 flex items-baseline justify-between gap-3">
          <p className="text-xs text-subtle">{t("examenClinique.progress")}</p>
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
          aria-label={t("examenClinique.progressAria", { title: system.title })}
        >
          <div className="h-full rounded-full bg-primary" style={{ width: pct + "%" }} />
        </div>
        <p className="mt-2 text-xs text-subtle">
          {t("examenClinique.unlockThreshold", { threshold: getUnlockThreshold() })}
        </p>
      </div>

      <ul className="mt-4 space-y-2">
        {lessons.map((meta) => {
          const progressLocked = !isLessonUnlocked(meta.order, previousLessonId(meta.system, meta.order));
          const done = isLessonComplete(meta.id);
          const badge = meta.isFree
            ? meta.kind === "ecos"
              ? t("examenClinique.badge.stationFree")
              : t("examenClinique.badge.free")
            : meta.kind === "ecos"
              ? t("examenClinique.badge.stationPremium")
              : t("examenClinique.badge.premium");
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
                    {t("examenClinique.durationMin", { count: meta.durationMin })} · {badge}
                  </p>
                </div>
                <span className="text-xs text-subtle">
                  {t("examenClinique.validateFirst", { order: meta.order - 1 })}
                </span>
              </li>
            );
          }
          return (
            <li key={meta.id} data-examen-row={meta.id} data-locked="false">
              <Link
                to="/examen-clinique"
                search={{ lesson: meta.id }}
                className="optimus-card flex items-center gap-3 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    {meta.order}. {meta.title}
                  </p>
                  <p className="mt-0.5 text-xs text-subtle">
                    {t("examenClinique.durationMin", { count: meta.durationMin })} · {badge}
                    {done ? t("examenClinique.lessonDone", { score: bestScore(meta.id) }) : ""}
                  </p>
                </div>
                {done ? (
                  <CheckCircle2 className="size-5 shrink-0 text-success" aria-hidden />
                ) : (
                  <ChevronRight className="size-5 shrink-0 text-subtle" aria-hidden />
                )}
              </Link>
            </li>
          );
        })}
      </ul>

      <p className="mt-6 text-xs leading-relaxed text-subtle">
        {t("examenClinique.footnote")}
      </p>

      <div className="mt-4 text-center">
        <button
          type="button"
          className="inline-flex min-h-11 items-center justify-center px-4 py-2 text-xs text-subtle underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          data-examen-unlock-all={unlockAll}
          onClick={() => {
            const next = !unlockAll;
            setUnlockAll(next);
            setUnlockAllState(next);
            onToggleUnlockAll();
          }}
        >
          {unlockAll
            ? t("examenClinique.lockAll")
            : t("examenClinique.unlockAll")}
        </button>
      </div>
    </div>
  );
}

// ── Lecture d'une leçon ─────────────────────────────────────────────────────

type LessonState = { status: "loading" } | { status: "error" } | LessonLoad;

function LessonView({ meta, onDone }: { meta: LessonMeta; onDone: () => void }) {
  const { t } = useI18n();
  const contentSession = useSyncExternalStore(
    subscribeContentSession,
    getContentSessionSnapshot,
    getContentServerSnapshot,
  );
  const [state, setState] = useState<LessonState>({ status: "loading" });
  const [reloadTick, setReloadTick] = useState(0);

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
        if (!cancelled) setState({ status: "error" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [meta.id, contentSession.generation, reloadTick]);

  return (
    <div>
      <Link
        to="/examen-clinique"
        search={{ system: meta.system }}
        className="inline-flex min-h-11 items-center text-sm text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {t("examenClinique.backToParcours", { title: getSystem(meta.system)?.title ?? "" })}
      </Link>

      {state.status === "loading" ? (
        <div
          className="optimus-card mt-4 h-40 animate-pulse p-5"
          role="status"
          aria-busy="true"
          aria-live="polite"
          data-examen-lesson="loading"
        >
          <span className="sr-only">{t("examenClinique.lessonLoading")}</span>
        </div>
      ) : state.status === "locked" ? (
        <div className="mt-4" data-examen-lesson="locked">
          <ContentLocked />
        </div>
      ) : state.status === "error" ? (
        <div className="optimus-card mt-4 p-6 text-center" role="alert" data-examen-lesson="error">
          <p className="font-display text-lg">{t("examenClinique.lessonUnavailable")}</p>
          <p className="mt-2 text-sm text-muted">
            {t("examenClinique.lessonUnavailableBody")}
          </p>
          <button
            type="button"
            onClick={() => setReloadTick((tick) => tick + 1)}
            className={buttonVariants({ size: "sm", className: "mt-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg" })}
          >
            {t("examenClinique.retry")}
          </button>
        </div>
      ) : state.status === "missing" ? (
        <div className="optimus-card mt-4 p-6 text-center" data-examen-lesson="missing">
          <p className="font-display text-lg">{t("examenClinique.lessonPreparing")}</p>
          <p className="mt-2 text-sm text-muted">{t("examenClinique.lessonNotPublished")}</p>
        </div>
      ) : (
        <LessonReader key={state.data.id} lesson={state.data} meta={meta} onDone={onDone} />
      )}
    </div>
  );
}

/** Rendu de la leçon : objectifs, contenu, checklist, pièges, points clés, quiz, sources. */
function LessonReader({ lesson, meta, onDone }: { lesson: Lesson; meta: LessonMeta; onDone: () => void }) {
  const { t } = useI18n();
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
    meta.kind === "ecos"
      ? t("examenClinique.kind.ecos")
      : meta.kind === "fondation"
        ? t("examenClinique.kind.foundation")
        : t("examenClinique.kind.technique");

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
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-subtle">
        {getSystem(lesson.system)?.title ?? lesson.system} · {kindLabel} ·{" "}
        {t("examenClinique.durationMin", { count: lesson.durationMin })}
      </p>
      <h1 className="mt-1 font-display text-2xl font-medium">{lesson.title}</h1>

      <div className="optimus-card mt-4 p-5">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-subtle">
          {t("examenClinique.objectives")}
        </p>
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
        <section className="mt-4 rounded-[var(--radius-lg)] border-l-4 border-warn bg-warn/10 p-4" data-examen-errors>
          <p className="flex items-center gap-2 text-sm font-semibold text-warn">
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
            {t("examenClinique.commonErrors")}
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
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-subtle">
          {t("examenClinique.keyPoints")}
        </p>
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
        <h2 className="font-display text-xl font-medium">{t("examenClinique.quiz.title")}</h2>
        <p className="mt-1 text-sm text-muted">
          {t("examenClinique.quiz.intro", { total, passLine })}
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
                  const choiceClass = submitted
                    ? ci === q.correct
                      ? "font-semibold text-success"
                      : selected
                        ? "text-danger"
                        : undefined
                    : undefined;
                  return (
                    <label
                      key={ci}
                      className="flex min-h-11 items-center gap-2 px-2 py-2.5 text-sm"
                      style={{ opacity: submitted && !selected && ci !== q.correct ? 0.6 : 1 }}
                    >
                      <input
                        type="radio"
                        className="mt-0.5 size-4 shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
                        checked={selected}
                        disabled={submitted}
                        name={"examen-clinique-q-" + qi}
                        onChange={() => setAnswers((prev) => prev.map((v, i) => (i === qi ? ci : v)))}
                      />
                      <span className={choiceClass}>{choice}</span>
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
              {t("examenClinique.quiz.submit")}
            </button>
          ) : (
            <div className="optimus-card p-4 text-center" data-examen-score={scoreSaved ?? 0}>
              <p className="font-display text-2xl">{scoreSaved ?? 0} %</p>
              <p className="mt-1 text-sm text-muted">
                {(scoreSaved ?? 0) >= passLine
                  ? t("examenClinique.quiz.passed")
                  : t("examenClinique.quiz.failed")}
              </p>
            </div>
          )}
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <Link
              to="/examen-clinique"
              search={{ system: lesson.system }}
              className="inline-flex min-h-11 items-center justify-center text-center text-sm text-muted underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t("examenClinique.backToParcoursShort")}
            </Link>
            {next ? (
              nextUnlocked ? (
                <Link
                  to="/examen-clinique"
                  search={{ lesson: next.id }}
                  className={buttonVariants({ size: "sm", className: "min-h-11 justify-center gap-1.5" })}
                >
                  {t("examenClinique.nextLesson", { order: next.order, title: next.title })}
                  <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              ) : (
                <p className="text-center text-xs text-subtle">
                  {t("examenClinique.validateQuizToOpen", { order: next.order })}
                </p>
              )
            ) : (
              <Link
                to="/examen-clinique"
                search={{ system: undefined }}
                className="inline-flex min-h-11 items-center justify-center text-center text-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t("examenClinique.chooseAnotherSystem")}
              </Link>
            )}
          </div>
        </div>
      </div>

      {lesson.sources && lesson.sources.length > 0 ? (
        <SourcesView sources={lesson.sources} />
      ) : (
        <p className="mt-8 border-t border-border pt-4 text-xs leading-relaxed text-muted">
          {t("examenClinique.referencePrefix")}
          <strong>{t("examenClinique.source.title")}</strong>
          {t("examenClinique.referenceSuffix")}
        </p>
      )}

      <p className="mt-6 border-t border-border pt-3 text-xs leading-relaxed text-subtle">
        {lesson.disclaimer ?? t("examenClinique.defaultDisclaimer")}
      </p>
    </article>
  );
}

// ── Checklist d'entraînement ────────────────────────────────────────────────

function ChecklistView({ lessonId, checklist }: { lessonId: string; checklist: LessonChecklist }) {
  const { t } = useI18n();
  const [checked, setChecked] = useState<boolean[]>(() => checklist.items.map(() => false));
  const done = checked.filter(Boolean).length;
  const total = checklist.items.length;
  const criticalMissing = checklist.items.filter((item, index) => item.critical && !checked[index]).length;
  const allDone = done === total;

  return (
    <section className="optimus-card mt-6 p-5" data-examen-checklist data-checklist-lesson={lessonId}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-subtle">
            {t("examenClinique.checklist.title")}
          </p>
          <h2 className="mt-1 font-display text-lg font-medium">{checklist.title}</h2>
        </div>
        {checklist.durationMin ? (
          <span className="flex items-center gap-1 text-xs text-subtle">
            <Clock className="size-3.5" aria-hidden />
            {t("examenClinique.durationMin", { count: checklist.durationMin })}
          </span>
        ) : null}
      </div>
      {checklist.instruction ? <p className="mt-2 text-sm leading-relaxed text-muted">{checklist.instruction}</p> : null}

      <div className="mt-3 flex items-baseline justify-between gap-3">
        <p className="text-xs text-subtle">
          {t("examenClinique.checklist.checked", { done, total })}
        </p>
        <p className="text-xs text-subtle">
          {criticalMissing === 0
            ? t("examenClinique.checklist.criticalDone")
            : t("examenClinique.checklist.criticalMissing", { count: criticalMissing })}
        </p>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary">
        <div className="h-full rounded-full bg-primary" style={{ width: Math.round((done / total) * 100) + "%" }} />
      </div>

      <ul className="mt-4 space-y-2">
        {checklist.items.map((item, index) => (
          <li key={index}>
            <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[var(--radius-md)] px-2 py-2.5 hover:bg-secondary/40">
              <input
                type="checkbox"
                className="mt-0.5 size-4 shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
                checked={checked[index] ?? false}
                onChange={() =>
                  setChecked((prev) => prev.map((value, i) => (i === index ? !value : value)))
                }
              />
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-1.5 text-sm">
                  {item.label}
                  {item.critical ? (
                    <span className="rounded-full bg-warn/15 px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-warn">
                      {t("examenClinique.checklist.critical")}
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
        <p className={allDone ? "text-xs text-success" : "text-xs"}>
          {allDone
            ? t("examenClinique.checklist.complete")
            : t("examenClinique.checklist.incomplete")}
        </p>
        <button
          type="button"
          className="inline-flex min-h-11 items-center gap-1 text-xs text-subtle underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => setChecked(checklist.items.map(() => false))}
        >
          <RotateCcw className="size-3" aria-hidden />
          {t("examenClinique.checklist.restart")}
        </button>
      </div>
    </section>
  );
}

function SourcesView({ sources }: { sources: SourceRef[] }) {
  const { t } = useI18n();
  return (
    <section className="mt-8 border-t border-border pt-4" data-examen-sources>
      <h2 className="font-display text-sm font-medium">{t("examenClinique.sources.title")}</h2>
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
                  {t("examenClinique.sources.consult")}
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
  const { t } = useI18n();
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
    const toneClass: Record<string, string> = {
      info: "bg-info/10 border-info",
      success: "bg-success/10 border-success",
      warning: "bg-warn/10 border-warn",
      danger: "bg-danger/10 border-danger",
    };
    const textToneClass: Record<string, string> = {
      info: "text-info",
      success: "text-success",
      warning: "text-warn",
      danger: "text-danger",
    };
    return (
      <div
        className={cn(
          "rounded-[var(--radius-lg)] border-l-4 p-4",
          toneClass[block.tone] ?? toneClass.info,
        )}
        data-examen-callout={block.tone}
      >
        {block.title ? (
          <p className={cn("flex items-center gap-2 text-sm font-semibold", textToneClass[block.tone] ?? textToneClass.info)}>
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
      <div
        className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        tabIndex={0}
        role="region"
        aria-label={t("examenClinique.tableAria")}
      >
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
