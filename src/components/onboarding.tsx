import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { BookOpen, ChevronDown, ChevronLeft, ChevronUp, Sparkles } from "lucide-react";
import { CLINICAL_CASES, DIAGNOSTIC_CASES, GOALS, useCatalogVersion } from "@/content/catalog";
import { pickTodayQuestions } from "@/core/quiz-engine";
import type { StudyLevel } from "@/core/types";
import { SUBJECT_CATEGORIES } from "@/data/onboarding";
import { hasDemarcheContent } from "@/lib/demarches/catalog";
import { track } from "@/lib/analytics/client";
import { MadagascarMark, Wordmark } from "@/components/brand/marks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MedicalDisclaimer } from "@/components/legal/medical-disclaimer";
import { useI18n } from "@/i18n";
import { hasAccess, useAllDecks, useOptimus } from "@/state/store";

const MAX_SUBJECTS = 6;
const TOTAL_STEPS = 3;
const ONBOARDING_DRAFT_KEY = "optimus.onboardingDraft";

const LEVEL_GROUPS: {
  id: string;
  label: string;
  proposalLabel: string;
  focusKey: string;
  value: StudyLevel;
}[] = [
  { id: "l1-2", label: "L1–L2", proposalLabel: "L1–L2", focusKey: "onb.levelL12Focus", value: 2 },
  { id: "l3-4", label: "L3–L4", proposalLabel: "L3–L4", focusKey: "onb.levelL34Focus", value: 4 },
  { id: "l5-6", label: "L5–6", proposalLabel: "L5", focusKey: "onb.levelL56Focus", value: 5 },
  {
    id: "interne",
    label: "Interne",
    proposalLabel: "Interne",
    focusKey: "onb.levelInternFocus",
    value: 6,
  },
];

const SUBJECT_SUGGESTIONS: Record<string, string[]> = {
  "l1-2": ["Anatomie", "Physiologie", "Biostatistiques"],
  "l3-4": ["Sémiologie", "Pharmacologie", "Infectiologie"],
  "l5-6": ["Cardiologie", "Urgences", "Pneumologie"],
  interne: ["Urgences", "Cardiologie", "Infectiologie"],
};

const ALL_SUBJECTS = Object.values(SUBJECT_CATEGORIES).flat();

type FallbackActivity = {
  to: string;
  surface: "cas" | "demarche";
};

function findFreeFallbackActivity(): FallbackActivity {
  // Priorité au cas clinique gratuit : ses étapes sont présentes dans l'index
  // public, alors que les démarches enrichies sont des projections premium dont
  // `steps` est retiré sans jeton. Ouvrir une démarche sans étapes ferait
  // planter la route — donc on ne la propose que si elle est réellement chargée.
  const freeCase =
    CLINICAL_CASES.find((c) => c.access === "free") ??
    CLINICAL_CASES.find((c) => Array.isArray(c.steps) && c.steps.length > 0);
  if (freeCase) {
    return { to: `/cas/${freeCase.id}`, surface: "cas" };
  }
  const freeFiche = DIAGNOSTIC_CASES.find(
    (d) => hasDemarcheContent(d.id) && Array.isArray(d.steps) && d.steps.length > 0,
  );
  if (freeFiche) {
    return { to: `/demarche/${freeFiche.id}`, surface: "demarche" };
  }
  return { to: "/cas", surface: "cas" };
}

export function Onboarding() {
  useCatalogVersion();
  const navigate = useNavigate();
  const onboarded = useOptimus((s) => s.profile.onboarded);
  const complete = useOptimus((s) => s.completeOnboarding);
  const progress = useOptimus((s) => s.progress);
  const entitlements = useOptimus((s) => s.entitlements);
  const tier = useOptimus((s) => s.profile.tier);
  const decks = useAllDecks();
  const { t } = useI18n();

  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [levelGroup, setLevelGroup] = useState<string>("l5-6");
  const [goal, setGoal] = useState("edn");
  const [subjects, setSubjects] = useState<string[]>(SUBJECT_SUGGESTIONS["l5-6"]);
  const [showAllSubjects, setShowAllSubjects] = useState(false);
  const [draftLoaded, setDraftLoaded] = useState(false);

  // Reprise où quitté : le brouillon est restauré après le montage (SSR-safe)
  // et sauvegardé à chaque changement — effacé à la fin ou au passage.
  useEffect(() => {
    if (onboarded) {
      try {
        window.localStorage.removeItem(ONBOARDING_DRAFT_KEY);
      } catch {
        // stockage indisponible
      }
      return;
    }
    try {
      const raw = window.localStorage.getItem(ONBOARDING_DRAFT_KEY);
      if (raw) {
        const draft = JSON.parse(raw) as Record<string, unknown>;
        // Les réponses sont restaurées même à l'étape 1 : un rafraîchissement ne
        // doit jamais faire perdre le nom déjà saisi. Seule la navigation est
        // conditionnée à une étape avancée, pour ne pas sauter l'écran d'accueil.
        if (typeof draft.name === "string") setName(draft.name);
        if (
          typeof draft.levelGroup === "string" &&
          SUBJECT_SUGGESTIONS[draft.levelGroup] !== undefined
        ) {
          setLevelGroup(draft.levelGroup);
        }
        if (typeof draft.goal === "string") setGoal(draft.goal);
        if (Array.isArray(draft.subjects)) {
          setSubjects(draft.subjects.filter((s): s is string => typeof s === "string"));
        }
        const savedStep = Number(draft.step);
        if (Number.isInteger(savedStep) && savedStep >= 1) {
          setStep(Math.min(savedStep, TOTAL_STEPS - 1));
        }
      }
    } catch {
      // brouillon illisible — on repart de la première étape
    }
    setDraftLoaded(true);
  }, [onboarded]);

  useEffect(() => {
    if (!draftLoaded || onboarded) return;
    try {
      window.localStorage.setItem(
        ONBOARDING_DRAFT_KEY,
        JSON.stringify({ step, name, levelGroup, goal, subjects }),
      );
    } catch {
      // stockage indisponible — l’onboarding reste utilisable
    }
  }, [draftLoaded, onboarded, step, name, levelGroup, goal, subjects]);

  const unlockedDecks = useMemo(
    () => decks.filter((d) => hasAccess(d, entitlements, tier)),
    [decks, entitlements, tier],
  );

  const todayQuestions = useMemo(
    () => pickTodayQuestions(unlockedDecks, progress, 10),
    [unlockedDecks, progress],
  );

  // Calculé à chaque rendu : le catalogue arrive de façon asynchrone, et le
  // repli doit viser un cas réellement chargé, pas la liste vide du 1er rendu.
  const fallbackActivity = findFreeFallbackActivity();

  if (onboarded) return null;

  const currentGroup = LEVEL_GROUPS.find((g) => g.id === levelGroup) ?? LEVEL_GROUPS[2];
  const primarySubject =
    subjects[0] ?? SUBJECT_SUGGESTIONS[levelGroup]?.[0] ?? "Cardiologie";
  const selectedGoalLabel = GOALS.find((g) => g.id === goal)?.label ?? GOALS[0].label;

  function toggleSubject(sub: string) {
    setSubjects((cur) =>
      cur.includes(sub)
        ? cur.filter((s) => s !== sub)
        : cur.length >= MAX_SUBJECTS
          ? cur
          : [...cur, sub],
    );
  }

  function selectLevel(id: string) {
    setLevelGroup(id);
    setSubjects(SUBJECT_SUGGESTIONS[id] ?? []);
  }

  function clearDraft() {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.removeItem(ONBOARDING_DRAFT_KEY);
    } catch {
      // stockage indisponible
    }
  }

  function saveProfile(finalSubjects: string[]) {
    clearDraft();
    complete({
      displayName: name.trim() || "Nouveau",
      studyYear: typeof currentGroup.value === "number" ? currentGroup.value : 0,
      studyLevel: currentGroup.value,
      goal,
      prioritySubjects: finalSubjects.length > 0 ? finalSubjects : [primarySubject],
      onboarded: true,
    });
  }

  function startFirstActivity() {
    saveProfile(subjects);
    if (todayQuestions.length > 0) {
      track("onboarding_done", { step, plan: "free", count: todayQuestions.length });
      void navigate({ to: "/revue", search: { mode: "today" } });
      return;
    }
    track("onboarding_done", { step, plan: "free", reason: "no_questions" });
    track("first_content_viewed", {
      surface: fallbackActivity.surface,
      reason: "no_questions",
    });
    void navigate({ to: fallbackActivity.to });
  }

  function exploreLibrary() {
    saveProfile(subjects);
    track("onboarding_done", { step, plan: "free", source: "library" });
    void navigate({ to: "/bibliotheque" });
  }

  function skip() {
    clearDraft();
    track("onboarding_done", { step, plan: "free", reason: "skipped" });
    complete({
      displayName: name.trim() || "Nouveau",
      studyYear: 5,
      studyLevel: 5 as StudyLevel,
      goal: "edn",
      prioritySubjects: ["Cardiologie"],
      onboarded: true,
    });
  }

  const visibleSubjects = showAllSubjects
    ? ALL_SUBJECTS
    : Array.from(new Set([...(SUBJECT_SUGGESTIONS[levelGroup] ?? []), ...subjects]));

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="flex min-h-dvh flex-col bg-bg px-4 py-6 text-fg outline-none sm:px-5 sm:py-8"
    >
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
        <div className="flex items-center justify-between gap-2">
          <Wordmark />
          {step < TOTAL_STEPS - 1 ? (
            <button
              type="button"
              onClick={skip}
              className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] px-2 text-xs font-medium text-muted underline-offset-4 hover:text-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t("onb.skipStart")}
            </button>
          ) : null}
        </div>

        {/* Barre de progression */}
        <div className="mt-5 flex items-center gap-1.5" aria-hidden>
          {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
            <span
              key={i}
              className={`h-1 flex-1 rounded-full transition-colors ${
                i <= step ? "bg-primary" : "bg-secondary"
              }`}
            />
          ))}
        </div>
        <p className="optimus-kicker mt-2 text-[11px] uppercase tracking-[0.16em]">
          {t("onb.step", { current: step + 1, total: TOTAL_STEPS })}
        </p>

        {/* Écran 1 — Bienvenue */}
        {step === 0 ? (
          <div className="mt-8 flex flex-1 flex-col">
            <MadagascarMark className="mb-5 h-14 w-9 text-primary/80" />
            <h1 className="font-display text-3xl font-medium tracking-tight">
              {t("onb.welcomeTitle")}
            </h1>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted">
              {t("onb.pitch")}
            </p>
            <label className="mt-7 text-xs font-medium text-muted" htmlFor="name">
              {t("onb.nameLabel")}
            </label>
            <Input
              id="name"
              className="mt-2 min-h-[44px]"
              placeholder={t("onb.namePlaceholder")}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <p className="mt-2 text-xs text-muted">{t("onb.nameHint")}</p>
            <Button className="mt-auto min-h-[44px]" size="lg" onClick={() => setStep(1)}>
              {t("onb.startFirstSession")}
            </Button>
          </div>
        ) : null}

        {/* Écran 2 — Niveau, objectif & matières prioritaires */}
        {step === 1 ? (
          <div className="mt-6 flex flex-1 flex-col">
            <h2 className="font-display text-2xl font-medium tracking-tight">
              {t("onb.levelTitle")}
            </h2>
            <p className="mt-1 text-sm text-muted">{t("onb.levelHint")}</p>

            {/* Niveau d'étude */}
            <div
              className="mt-4 grid grid-cols-2 gap-2"
              role="radiogroup"
              aria-label={t("onb.levelTitle")}
            >
              {LEVEL_GROUPS.map((g) => {
                const selected = levelGroup === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => selectLevel(g.id)}
                    className={`flex min-h-[44px] flex-col items-start rounded-[var(--radius-md)] px-3.5 py-2.5 text-left shadow-[var(--shadow-border)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      selected ? "bg-primary-soft ring-1 ring-primary" : "bg-card hover:bg-secondary/50"
                    }`}
                  >
                    <span className="text-sm font-medium">{g.label}</span>
                    <span className="text-xs text-muted">{t(g.focusKey)}</span>
                  </button>
                );
              })}
            </div>

            {/* Objectif principal */}
            <p className="mt-5 text-xs font-medium uppercase tracking-[0.14em] text-muted">
              {t("onb.goalTitle")}
            </p>
            <div
              className="mt-2 grid grid-cols-2 gap-2"
              role="radiogroup"
              aria-label={t("onb.goalTitle")}
            >
              {GOALS.slice(0, 4).map((g) => {
                const selected = goal === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setGoal(g.id)}
                    className={`flex min-h-[44px] items-center rounded-[var(--radius-md)] px-3 py-2 text-left text-xs font-medium shadow-[var(--shadow-border)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      selected ? "bg-primary-soft ring-1 ring-primary" : "bg-card hover:bg-secondary/50"
                    }`}
                  >
                    {g.label}
                  </button>
                );
              })}
            </div>

            {/* Matières prioritaires */}
            <div className="mt-5 flex items-center gap-2">
              <Sparkles className="size-3.5 text-primary" aria-hidden />
              <p className="optimus-kicker text-[11px] font-medium uppercase tracking-[0.16em]">
                {t("onb.suggested")}
              </p>
              <span className="ml-auto text-xs text-muted">
                {subjects.length}/{MAX_SUBJECTS}
              </span>
            </div>
            <div
              className="mt-2 flex flex-wrap gap-2"
              role="group"
              aria-label={t("onb.subjectsTitle")}
            >
              {visibleSubjects.map((s) => {
                const active = subjects.includes(s);
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => toggleSubject(s)}
                    aria-pressed={active}
                    className={`inline-flex min-h-[44px] items-center rounded-full px-3.5 text-xs font-medium shadow-[var(--shadow-border)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      active
                        ? "bg-primary text-primary-fg"
                        : "bg-card text-fg hover:bg-secondary/60"
                    }`}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setShowAllSubjects((v) => !v)}
              className="mt-2 inline-flex min-h-[44px] items-center gap-1 self-start text-xs font-medium text-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {showAllSubjects ? (
                <>
                  <ChevronUp className="size-3.5" aria-hidden />
                  {t("onb.hideSubjects")}
                </>
              ) : (
                <>
                  <ChevronDown className="size-3.5" aria-hidden />
                  {t("onb.modifySubjects")}
                </>
              )}
            </button>

            <div className="mt-auto flex items-center gap-2 pt-4">
              <Button
                variant="secondary"
                size="lg"
                className="min-h-[44px]"
                onClick={() => setStep(0)}
              >
                <ChevronLeft className="size-4" aria-hidden />
                {t("onb.back")}
              </Button>
              <Button
                className="min-h-[44px] flex-1"
                size="lg"
                onClick={() => setStep(2)}
              >
                {t("onb.continue")}
              </Button>
            </div>
          </div>
        ) : null}

        {/* Écran 3 — Première activité */}
        {step === 2 ? (
          <div className="mt-8 flex flex-1 flex-col">
            <h2 className="font-display text-2xl font-medium tracking-tight">
              {t("onb.activityTitle")}
            </h2>
            <p className="mt-2 text-sm text-muted">{t("onb.activitySubtitle")}</p>

            <div className="mt-6 rounded-[var(--radius-xl)] bg-card p-5 shadow-[var(--shadow-border)]">
              <p className="optimus-kicker text-[11px] font-medium uppercase tracking-[0.16em]">
                {selectedGoalLabel}
              </p>
              <p className="mt-2 font-display text-xl font-medium tracking-tight">
                {todayQuestions.length > 0
                  ? t("onb.activityQuestions", {
                      count: todayQuestions.length,
                      level: currentGroup.proposalLabel,
                      subject: primarySubject,
                    })
                  : t("onb.activityFallback", {
                      level: currentGroup.proposalLabel,
                      subject: primarySubject,
                    })}
              </p>
              {todayQuestions.length === 0 ? (
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  {t("onb.activityFallbackDesc")}
                </p>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-1.5">
                {(subjects.length > 0 ? subjects : [primarySubject]).map((s) => (
                  <span
                    key={s}
                    className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-fg"
                  >
                    {s}
                  </span>
                ))}
              </div>
            </div>

            <MedicalDisclaimer />

            <div className="mt-auto flex flex-col gap-2 pt-4">
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="lg"
                  className="min-h-[44px]"
                  onClick={() => setStep(1)}
                >
                  <ChevronLeft className="size-4" aria-hidden />
                  {t("onb.back")}
                </Button>
                <Button
                  className="min-h-[44px] flex-1"
                  size="lg"
                  onClick={startFirstActivity}
                >
                  {t("onb.startFirstSession")}
                </Button>
              </div>
              <button
                type="button"
                onClick={exploreLibrary}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[var(--radius-md)] text-sm font-medium text-muted underline-offset-4 hover:text-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <BookOpen className="size-4" aria-hidden />
                {t("onb.exploreLibrary")}
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </main>
  );
}
