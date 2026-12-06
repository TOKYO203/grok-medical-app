import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  Flame,
  Layers3,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trophy,
} from "lucide-react";
import type { SigneItem } from "@/core/signes/types";
import { SigneView } from "@/components/signes/signe-view";
import { ChapterIcon } from "@/components/signes/signe-book";
import {
  CHAPTERS,
  bookOrder,
  chapterItems,
  chapterOf,
  getChapter,
} from "@/lib/signes/book";
import type { SignesProgress } from "@/lib/signes/progress";
import { cn } from "@/lib/utils";

/** Mélange déterministe (une même graine redonne le même ordre). */
function shuffleWithSeed<T>(source: readonly T[], seed: number): T[] {
  const copy = [...source];
  let state = seed >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [copy[index], copy[swap]] = [copy[swap], copy[index]];
  }
  return copy;
}

/**
 * L'ENTRAÎNEMENT — un deck à la fois.
 *
 * Deux façons de constituer le deck : le livre entier (ordre éditorial) ou un
 * chapitre. « Mélanger » change l'ordre sans jamais retirer de fiche : on ne
 * peut donc pas éviter une carte difficile en la sautant.
 */
export function SignesTraining({
  catalog,
  progress,
  initialChapter,
  startFicheId,
  onAnswer,
  onOpenFiche,
  onExit,
}: {
  catalog: readonly SigneItem[];
  progress: SignesProgress;
  initialChapter?: string;
  startFicheId?: string;
  onAnswer: (ficheId: string, correct: boolean) => void;
  onOpenFiche: (ficheId: string) => void;
  onExit: () => void;
}) {
  const [chapterId, setChapterId] = useState<string | undefined>(
    initialChapter && getChapter(initialChapter) ? initialChapter : undefined,
  );
  const [pendingStart, setPendingStart] = useState<string | undefined>(startFicheId);
  const [seed, setSeed] = useState(0);
  const [index, setIndex] = useState(0);
  const [done, setDone] = useState(false);
  const [session, setSession] = useState({ answered: 0, correct: 0 });

  const items = useMemo(() => {
    const pool = chapterId ? chapterItems(catalog, chapterId) : bookOrder(catalog);
    const startIndex = pendingStart ? pool.findIndex((item) => item.id === pendingStart) : -1;
    const rotated =
      startIndex > 0 ? [...pool.slice(startIndex), ...pool.slice(0, startIndex)] : [...pool];
    return seed === 0 ? rotated : shuffleWithSeed(rotated, seed);
  }, [catalog, chapterId, pendingStart, seed]);

  useEffect(() => {
    setIndex(0);
    setDone(false);
    setSession({ answered: 0, correct: 0 });
  }, [chapterId, seed, pendingStart]);

  const safeIndex = Math.min(index, items.length - 1);
  const currentItem = items[safeIndex];
  const chapter = chapterId ? getChapter(chapterId) : undefined;

  function chooseChapter(next: string | undefined) {
    setChapterId(next);
    setPendingStart(undefined);
  }

  function retry() {
    setPendingStart(undefined);
    setSeed(Date.now());
    setIndex(0);
    setDone(false);
    setSession({ answered: 0, correct: 0 });
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-2xl">
        <div className="optimus-card p-6 text-center">
          <p className="font-display text-lg">Cette série est vide</p>
          <p className="mt-2 text-sm text-muted">Choisissez un autre chapitre ou le livre entier.</p>
          <button
            type="button"
            onClick={() => chooseChapter(undefined)}
            className="mt-4 inline-flex h-10 items-center gap-2 rounded-[var(--radius-md)] bg-primary px-4 text-sm font-medium text-primary-fg"
          >
            <Layers3 className="size-4" aria-hidden /> Tout le livre
          </button>
        </div>
      </div>
    );
  }

  if (done) {
    const percent = session.answered === 0 ? 0 : Math.round((session.correct / session.answered) * 100);
    return (
      <div className="mx-auto max-w-2xl" data-signe-session="done">
        <div className="optimus-card optimus-session-complete overflow-hidden">
          <div className="border-b border-border/70 bg-primary/8 px-6 py-5 text-center">
            <span className="mx-auto inline-flex size-14 items-center justify-center rounded-full bg-accent/15 text-accent">
              <Trophy className="size-7" aria-hidden />
            </span>
            <h2 className="mt-3 font-display text-2xl font-medium">Série terminée</h2>
            <p className="mt-1 text-sm text-muted">
              {chapter ? `Chapitre « ${chapter.title} »` : "Tout le livre"} · {items.length} fiche
              {items.length > 1 ? "s" : ""}
            </p>
          </div>
          <div className="grid grid-cols-3 divide-x divide-border/70">
            <Metric label="Réponses" value={`${session.answered}`} />
            <Metric label="Réussite" value={`${percent}%`} />
            <Metric label="Série" value={`${progress.bestStreak}`} />
          </div>
          <div className="flex flex-col gap-2 p-5 sm:flex-row">
            <button
              type="button"
              onClick={retry}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-[var(--radius-md)] bg-primary px-4 text-sm font-medium text-primary-fg"
            >
              <RotateCcw className="size-4" aria-hidden /> Rejouer cette série
            </button>
            <button
              type="button"
              onClick={onExit}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-[var(--radius-md)] border border-border px-4 text-sm font-medium hover:bg-secondary"
            >
              <BookOpen className="size-4" aria-hidden /> Retour au livre
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl" data-signe-training={chapterId ?? "all"}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted">Raisonnement inversé — du cas au syndrome</p>
        <span
          className="rounded-full bg-secondary px-2 py-1 font-mono text-xs tabular-nums"
          data-signes-count={items.length}
        >
          {safeIndex + 1} / {items.length}
        </span>
      </div>

      {/* Filtres de deck : le livre entier ou un chapitre. */}
      <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button
          type="button"
          onClick={() => chooseChapter(undefined)}
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
            !chapterId
              ? "border-primary bg-primary text-primary-fg"
              : "border-border bg-card text-muted hover:text-fg",
          )}
        >
          <Layers3 className="size-3.5" aria-hidden /> Tout le livre
        </button>
        {CHAPTERS.map((entry) => {
          const active = entry.id === chapterId;
          return (
            <button
              key={entry.id}
              type="button"
              onClick={() => chooseChapter(entry.id)}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                active
                  ? "border-primary bg-primary text-primary-fg"
                  : "border-border bg-card text-muted hover:text-fg",
              )}
              data-signe-chapter-filter={entry.id}
            >
              <ChapterIcon icon={entry.icon} className="size-3.5" />
              {entry.title}
            </button>
          );
        })}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-muted">
        <span className="inline-flex items-center gap-1">
          <Award className="size-3.5" aria-hidden /> {progress.mastered.length}/{catalog.length} maîtrisées
        </span>
        <span className="inline-flex items-center gap-1">
          <Flame className="size-3.5" aria-hidden /> série {progress.streak}
        </span>
        <span className="inline-flex items-center gap-1">
          <Sparkles className="size-3.5" aria-hidden /> {progress.xp} XP
        </span>
        <button
          type="button"
          onClick={() => {
            setPendingStart(undefined);
            setSeed(Date.now());
          }}
          className="ml-auto inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 font-medium text-fg transition-colors hover:bg-secondary"
          title="Mélanger l'ordre de la série"
        >
          <Shuffle className="size-3" aria-hidden /> Mélanger
        </button>
      </div>

      <div className="mt-4">
        <SigneView
          key={currentItem.id}
          item={currentItem}
          chapterTitle={chapter?.title ?? "Le livre entier"}
          position={safeIndex + 1}
          total={items.length}
          streak={progress.streak}
          onAnswer={(correct) => {
            onAnswer(currentItem.id, correct);
            setSession((previous) => ({
              answered: previous.answered + 1,
              correct: previous.correct + (correct ? 1 : 0),
            }));
          }}
          onNext={() => {
            if (safeIndex < items.length - 1) {
              setIndex(safeIndex + 1);
            } else {
              setDone(true);
            }
          }}
          onOpenFiche={() => onOpenFiche(currentItem.id)}
          onExit={onExit}
        />
      </div>

      <div className="mt-4 flex items-center justify-between">
        <button
          type="button"
          disabled={safeIndex === 0}
          onClick={() => setIndex((i) => Math.max(0, i - 1))}
          className="inline-flex items-center gap-1 px-4 py-2 text-sm text-muted transition-colors hover:text-fg disabled:opacity-30"
        >
          <ArrowLeft className="size-4" aria-hidden /> Précédent
        </button>
        <button
          type="button"
          disabled={safeIndex === items.length - 1}
          onClick={() => setIndex((i) => Math.min(items.length - 1, i + 1))}
          className="inline-flex items-center gap-1 px-4 py-2 text-sm text-muted transition-colors hover:text-fg disabled:opacity-30"
        >
          Suivant
        </button>
      </div>

      <p className="mt-2 text-center text-[11px] text-muted">
        {chapterOf(currentItem.id)?.title} · fiche {safeIndex + 1} de la série
        <CheckCircle2 className="ml-1 inline size-3 align-[-2px] text-success" aria-hidden />
      </p>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-3 py-3 text-center">
      <p className="font-display text-xl font-medium tabular-nums">{value}</p>
      <p className="mt-0.5 text-[10px] uppercase tracking-[0.12em] text-muted">{label}</p>
    </div>
  );
}
