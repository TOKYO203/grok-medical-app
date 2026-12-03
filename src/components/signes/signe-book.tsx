import { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Baby,
  Bone,
  BookMarked,
  BookOpen,
  Brain,
  Bug,
  CheckCircle2,
  ChevronRight,
  Droplet,
  Droplets,
  Eye,
  FlaskConical,
  GraduationCap,
  HeartPulse,
  Lightbulb,
  MessagesSquare,
  Salad,
  ScanFace,
  Search,
  Sparkles,
  Stethoscope,
  Wind,
  type LucideIcon,
} from "lucide-react";
import type { SigneItem } from "@/core/signes/types";
import {
  CHAPTERS,
  buildSignIndex,
  chapterOf,
  ficheOfTheDay,
  ficheNumber,
  normalizeText,
  searchItems,
  type SignIndexEntry,
  type SigneChapter,
} from "@/lib/signes/book";
import {
  BADGES,
  countersFor,
  earnedBadges,
  levelForXp,
  type SignesProgress,
} from "@/lib/signes/progress";
import { cn } from "@/lib/utils";

const CHAPTER_ICONS: Record<string, LucideIcon> = {
  HeartPulse,
  Wind,
  Salad,
  Brain,
  MessagesSquare,
  FlaskConical,
  Droplets,
  Bone,
  Bug,
  Droplet,
  Baby,
  Eye,
  ScanFace,
  Stethoscope,
};

export function ChapterIcon({ icon, className }: { icon: string; className?: string }) {
  const Icon = CHAPTER_ICONS[icon] ?? BookOpen;
  return <Icon className={className} aria-hidden />;
}

function todayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${`${now.getMonth() + 1}`.padStart(2, "0")}-${`${now.getDate()}`.padStart(2, "0")}`;
}

function MasteryDot({ mastered }: { mastered: boolean }) {
  return mastered ? (
    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-success">
      <CheckCircle2 className="size-3" aria-hidden /> Maîtrisée
    </span>
  ) : (
    <span className="text-[11px] text-muted">Non maîtrisée</span>
  );
}

/* ------------------------------------------------------------------ */
/* PAGE D'ACCUEIL DU LIVRE                                             */
/* ------------------------------------------------------------------ */

export function SigneBook({
  items,
  progress,
  onOpenChapter,
  onOpenFiche,
  onOpenSign,
  onOpenIndex,
  onStartTraining,
  onOpenTrainingChapter,
  onReset,
}: {
  items: readonly SigneItem[];
  progress: SignesProgress;
  onOpenChapter: (chapterId: string) => void;
  onOpenFiche: (ficheId: string) => void;
  onOpenSign: (sign: string) => void;
  onOpenIndex: () => void;
  onStartTraining: () => void;
  onOpenTrainingChapter: (chapterId: string) => void;
  onReset: () => void;
}) {
  const [query, setQuery] = useState("");
  const results = useMemo(() => searchItems(items, query), [items, query]);
  const signIndex = useMemo(() => buildSignIndex(items), [items]);
  const counters = countersFor(progress, items.map((item) => item.id));
  const level = levelForXp(progress.xp);
  const badges = earnedBadges(progress, items.length);
  const fiche = ficheOfTheDay(items, todayKey());

  const popularSigns = useMemo(
    () =>
      [...signIndex]
        .sort((a, b) => b.itemIds.length - a.itemIds.length || a.label.localeCompare(b.label, "fr"))
        .slice(0, 10),
    [signIndex],
  );

  const chapterStats = useMemo(
    () =>
      CHAPTERS.map((chapter) => {
        const present = chapter.ids.filter((id) => items.some((item) => item.id === id));
        return { chapter, counters: countersFor(progress, present) };
      }),
    [items, progress],
  );

  if (query.trim()) {
    return (
      <div className="mx-auto max-w-3xl" data-signe-search={results.length}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-2xl font-medium">Recherche</h2>
          <button
            type="button"
            onClick={() => setQuery("")}
            className="text-xs text-muted underline decoration-dotted underline-offset-2 hover:text-fg"
          >
            Effacer
          </button>
        </div>
        <label className="mt-3 flex items-center gap-2 rounded-[var(--radius-md)] border border-border bg-card px-3 py-2.5">
          <Search className="size-4 text-muted" aria-hidden />
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Maladie, signe, mot du cas clinique…"
            className="w-full bg-transparent text-sm outline-none placeholder:text-muted/70"
            aria-label="Rechercher dans le livre"
          />
        </label>
        <p className="mt-3 text-xs text-muted">
          {results.length} fiche{results.length > 1 ? "s" : ""} trouvée{results.length > 1 ? "s" : ""}
        </p>
        <ul className="mt-3 space-y-2">
          {results.map((item) => {
            const chapter = chapterOf(item.id);
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onOpenFiche(item.id)}
                  className="optimus-card flex w-full items-center gap-3 p-4 text-left transition-colors hover:bg-secondary/50"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <ChapterIcon icon={chapter?.icon ?? "BookOpen"} className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-base font-medium">{item.disease}</span>
                    <span className="mt-0.5 block truncate text-xs text-muted">
                      {chapter?.title} · {item.signs.slice(0, 2).join(" · ")}
                    </span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
        {results.length === 0 ? (
          <p className="optimus-card mt-4 p-5 text-sm text-muted">
            Aucune fiche ne contient « {query} ». Essayez un signe (ictère, souffle, purpura…).
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl" data-signe-book="home">
      {/* Couverture du livre */}
      <section className="signe-cover relative overflow-hidden rounded-[var(--radius-xl)] border border-border bg-card p-6 shadow-[var(--shadow-soft)] sm:p-8">
        <div className="relative z-10 max-w-2xl">
          <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-accent">
            <BookMarked className="size-3.5" aria-hidden />
            Le livre des signes & syndromes
          </p>
          <h2 className="mt-3 font-display text-[2.1rem] font-medium leading-[1.05] sm:text-5xl">
            Apprendre par le raisonnement,
            <br className="hidden sm:block" /> pas par cœur.
          </h2>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted">
            {CHAPTERS.length} chapitres, {items.length} fiches : chaque syndrome se découvre
            d'abord par un cas, puis se vérifie par ses signes. Les illustrations viennent
            appuyer l'examen clinique, et l'index des signes permet de partir du symptôme.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onStartTraining}
              className="inline-flex h-11 items-center gap-2 rounded-[var(--radius-md)] bg-primary px-5 text-sm font-medium text-primary-fg transition-transform active:scale-[0.98]"
            >
              <GraduationCap className="size-4" aria-hidden />
              {progress.attempts === 0 ? "Commencer l'entraînement" : "Reprendre l'entraînement"}
            </button>
            <button
              type="button"
              onClick={() => fiche && onOpenFiche(fiche.id)}
              className="inline-flex h-11 items-center gap-2 rounded-[var(--radius-md)] border border-border bg-card px-4 text-sm font-medium transition-colors hover:bg-secondary"
            >
              <Sparkles className="size-4 text-accent" aria-hidden />
              Fiche du jour
            </button>
          </div>
        </div>

        <div className="relative z-10 mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Fiches lues" value={`${counters.seen}/${counters.total}`} />
          <Stat label="Maîtrisées" value={`${counters.percent}%`} />
          <Stat label="Série" value={progress.streak > 0 ? `${progress.streak} d'affilée` : "—"} />
          <Stat label="Niveau" value={`Niv. ${level.level}`} />
        </div>

        <div className="relative z-10 mt-4 flex items-center gap-3">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
            <div
              className="h-full rounded-full bg-gradient-to-r from-primary to-accent transition-[width] duration-500"
              style={{ width: `${counters.percent}%` }}
            />
          </div>
          <span className="text-[11px] tabular-nums text-muted">
            {counters.mastered} fiche{counters.mastered > 1 ? "s" : ""} maîtrisée
            {counters.mastered > 1 ? "s" : ""}
          </span>
        </div>
        <div className="signe-cover-rule pointer-events-none absolute -right-24 -top-24 size-72 rounded-full border border-accent/20" aria-hidden />
        <div className="signe-cover-rule pointer-events-none absolute -right-10 -top-10 size-40 rounded-full border border-accent/15" aria-hidden />
      </section>

      {/* Recherche */}
      <label className="mt-5 flex items-center gap-2 rounded-[var(--radius-md)] border border-border bg-card px-3 py-2.5 shadow-[var(--shadow-border)]">
        <Search className="size-4 text-muted" aria-hidden />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Chercher une maladie, un signe, un mot du cas…"
          className="w-full bg-transparent text-sm outline-none placeholder:text-muted/70"
          aria-label="Rechercher dans le livre"
        />
      </label>

      {/* Fiche du jour */}
      {fiche ? (
        <section className="mt-6" aria-labelledby="jour-titre">
          <div className="flex items-baseline justify-between gap-2">
            <h2 id="jour-titre" className="flex items-center gap-2 font-display text-xl font-medium">
              <Sparkles className="size-4 text-accent" aria-hidden />
              La fiche du jour
            </h2>
            <span className="text-[11px] text-muted">renouvelée chaque jour</span>
          </div>
          <button
            type="button"
            onClick={() => onOpenFiche(fiche.id)}
            className="optimus-card group mt-3 flex w-full flex-col gap-4 p-4 text-left transition-colors hover:bg-secondary/40 sm:flex-row sm:items-center sm:p-5"
          >
            {fiche.images?.[0] ? (
              <span className="w-full shrink-0 overflow-hidden rounded-[var(--radius-md)] sm:w-40">
                <img
                  src={fiche.images[0].src}
                  alt={fiche.images[0].alt}
                  className="block h-36 w-full object-cover sm:h-28"
                  loading="lazy"
                  decoding="async"
                />
              </span>
            ) : (
              <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <ChapterIcon icon={chapterOf(fiche.id)?.icon ?? "BookOpen"} className="size-6" />
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">
                {chapterOf(fiche.id)?.title} · fiche {ficheNumber(items, fiche.id)}
              </span>
              <span className="mt-1 block font-display text-xl font-medium">{fiche.disease}</span>
              <span className="mt-1.5 block text-sm text-muted">{fiche.signs.join(" · ")}</span>
            </span>
            <span className="inline-flex items-center gap-1 text-sm font-medium text-primary">
              Lire <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </span>
          </button>
        </section>
      ) : null}

      {/* Sommaire */}
      <section className="mt-8" aria-labelledby="sommaire-titre">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="sommaire-titre" className="font-display text-2xl font-medium">
            Le sommaire
          </h2>
          <span className="text-[11px] text-muted">{items.length} fiches</span>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {chapterStats.map(({ chapter, counters: chapterCounter }) => (
            <div
              key={chapter.id}
              className="optimus-card group flex flex-col p-4 transition-colors hover:bg-secondary/40"
            >
              <button
                type="button"
                onClick={() => onOpenChapter(chapter.id)}
                className="flex flex-1 flex-col text-left"
                data-signe-chapter-card={chapter.id}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <ChapterIcon icon={chapter.icon} className="size-5" />
                  </span>
                  <span className="font-mono text-[11px] text-muted">
                    {String(chapter.order).padStart(2, "0")}
                  </span>
                </div>
                <span className="mt-3 font-display text-lg font-medium leading-tight">{chapter.title}</span>
                <span className="mt-1 text-xs leading-relaxed text-muted">{chapter.subtitle}</span>
                <span className="mt-3 flex items-center gap-2">
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
                    <span
                      className="block h-full rounded-full bg-primary/80 transition-[width]"
                      style={{ width: `${chapterCounter.percent}%` }}
                    />
                  </span>
                  <span className="text-[11px] tabular-nums text-muted">
                    {chapterCounter.mastered}/{chapterCounter.total}
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => onOpenTrainingChapter(chapter.id)}
                className="mt-3 inline-flex items-center gap-1 self-start text-[11px] font-medium text-primary hover:underline"
              >
                <GraduationCap className="size-3" aria-hidden /> S'entraîner
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Index des signes */}
      <section className="mt-8" aria-labelledby="index-titre">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="index-titre" className="flex items-center gap-2 font-display text-2xl font-medium">
            <Stethoscope className="size-5 text-accent" aria-hidden />
            Partir du signe
          </h2>
          <button
            type="button"
            onClick={onOpenIndex}
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            Tout l'index <ArrowRight className="size-3.5" aria-hidden />
          </button>
        </div>
        <p className="mt-1 text-sm text-muted">
          Vous avez observé quelque chose : quels syndromes peuvent l'expliquer ?
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {popularSigns.map((entry) => (
            <button
              key={entry.normalized}
              type="button"
              onClick={() => onOpenSign(entry.label)}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-left text-xs leading-snug transition-colors hover:border-primary/40 hover:bg-primary/5"
            >
              <span className="font-medium">{entry.label}</span>
              <span className="rounded-full bg-secondary px-1.5 text-[10px] text-muted">{entry.itemIds.length}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-muted">
          {signIndex.length} signes distincts indexés dans le livre.
        </p>
      </section>

      {/* Collection / badges */}
      <section className="mt-8" aria-labelledby="collection-titre">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="collection-titre" className="flex items-center gap-2 font-display text-2xl font-medium">
            <Award className="size-5 text-accent" aria-hidden />
            Ma collection
          </h2>
          <span className="text-[11px] text-muted">
            {progress.xp} XP · niveau {level.level}
          </span>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {BADGES.map((badge) => {
            const earned = badges.some((entry) => entry.id === badge.id);
            return (
              <div
                key={badge.id}
                className={cn(
                  "rounded-[var(--radius-lg)] border p-4 transition-colors",
                  earned
                    ? "border-accent/35 bg-[color-mix(in_oklab,var(--app-accent)_8%,var(--app-card))]"
                    : "border-border bg-card/50",
                )}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "flex size-8 items-center justify-center rounded-full",
                      earned ? "bg-accent/15 text-accent" : "bg-secondary text-muted",
                    )}
                  >
                    {earned ? <Award className="size-4" aria-hidden /> : <Lightbulb className="size-4" aria-hidden />}
                  </span>
                  <span className={cn("text-sm font-medium", !earned && "text-muted")}>{badge.label}</span>
                  {earned ? <CheckCircle2 className="ml-auto size-4 text-success" aria-hidden /> : null}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted">{badge.description}</p>
              </div>
            );
          })}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
          <span>
            {counters.successRate}% de réussite sur {progress.attempts} réponse
            {progress.attempts > 1 ? "s" : ""} · meilleure série : {progress.bestStreak}
          </span>
          <button
            type="button"
            onClick={() => {
              if (window.confirm("Réinitialiser votre progression locale du livre ?")) onReset();
            }}
            className="underline decoration-dotted underline-offset-2 hover:text-danger"
          >
            Réinitialiser ma progression
          </button>
        </div>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[var(--radius-md)] border border-border/70 bg-bg/50 px-3 py-2 backdrop-blur">
      <p className="text-[10px] uppercase tracking-[0.12em] text-muted">{label}</p>
      <p className="mt-0.5 font-display text-lg font-medium tabular-nums">{value}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* CHAPITRE                                                            */
/* ------------------------------------------------------------------ */

export function SigneChapterView({
  chapter,
  items,
  progress,
  onBack,
  onOpenFiche,
  onStartTraining,
}: {
  chapter: SigneChapter;
  items: readonly SigneItem[];
  progress: SignesProgress;
  onBack: () => void;
  onOpenFiche: (ficheId: string) => void;
  onStartTraining: () => void;
}) {
  const chapterItems = useMemo(() => {
    const byId = new Map(items.map((item) => [item.id, item]));
    return chapter.ids.flatMap((id) => {
      const item = byId.get(id);
      return item ? [item] : [];
    });
  }, [chapter.ids, items]);
  const counters = countersFor(progress, chapterItems.map((item) => item.id));

  return (
    <div className="mx-auto max-w-3xl pb-16" data-signe-chapter={chapter.id}>
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-fg"
      >
        <ArrowLeft className="size-3.5" aria-hidden /> Le sommaire
      </button>

      <header className="mt-4 flex items-start gap-4">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <ChapterIcon icon={chapter.icon} className="size-7" />
        </span>
        <div className="min-w-0">
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
            Chapitre {String(chapter.order).padStart(2, "0")}
          </p>
          <h1 className="mt-0.5 font-display text-3xl font-medium leading-tight">{chapter.title}</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">{chapter.description}</p>
        </div>
      </header>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onStartTraining}
          className="inline-flex h-10 items-center gap-2 rounded-[var(--radius-md)] bg-primary px-4 text-sm font-medium text-primary-fg"
        >
          <GraduationCap className="size-4" aria-hidden /> S'entraîner sur ce chapitre
        </button>
        <span className="text-xs text-muted">
          {counters.mastered}/{counters.total} maîtrisées · {counters.percent}%
        </span>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-secondary">
        <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${counters.percent}%` }} />
      </div>

      <ol className="mt-6 space-y-2">
        {chapterItems.map((item, index) => {
          const mastered = progress.mastered.includes(item.id);
          const seen = progress.seen.includes(item.id);
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onOpenFiche(item.id)}
                className="optimus-card flex w-full items-center gap-3 p-3.5 text-left transition-colors hover:bg-secondary/40 sm:p-4"
              >
                <span className="w-7 shrink-0 text-center font-mono text-xs text-muted">
                  {String(index + 1).padStart(2, "0")}
                </span>
                {item.images?.[0] ? (
                  <img
                    src={item.images[0].src}
                    alt=""
                    className="size-14 shrink-0 rounded-[var(--radius-sm)] object-cover"
                    loading="lazy"
                    decoding="async"
                  />
                ) : (
                  <span className="flex size-14 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-secondary/60 text-[11px] text-muted">
                    {seen ? "vu" : "à lire"}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-display text-base font-medium">{item.disease}</span>
                  <span className="mt-0.5 block truncate text-xs text-muted">{item.signs.join(" · ")}</span>
                  <span className="mt-1 flex items-center gap-2">
                    <MasteryDot mastered={mastered} />
                    {item.images?.length ? (
                      <span className="text-[11px] text-muted">· {item.images.length} image(s)</span>
                    ) : null}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* INDEX DES SIGNES                                                    */
/* ------------------------------------------------------------------ */

export function SigneIndexView({
  items,
  progress,
  selectedSign,
  onSelectSign,
  onBack,
  onOpenFiche,
}: {
  items: readonly SigneItem[];
  progress: SignesProgress;
  selectedSign?: string;
  onSelectSign: (sign: string | undefined) => void;
  onBack: () => void;
  onOpenFiche: (ficheId: string) => void;
}) {
  const signIndex = useMemo(() => buildSignIndex(items), [items]);
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const needle = normalizeText(query);
    if (!needle) return signIndex;
    return signIndex.filter((entry) => entry.normalized.includes(needle));
  }, [query, signIndex]);

  const selected = selectedSign
    ? signIndex.find((entry) => normalizeText(entry.label) === normalizeText(selectedSign))
    : undefined;

  const byLetter = useMemo(() => {
    const groups = new Map<string, SignIndexEntry[]>();
    for (const entry of filtered) {
      const letter = normalizeText(entry.label).charAt(0).toUpperCase() || "#";
      const list = groups.get(letter) ?? [];
      list.push(entry);
      groups.set(letter, list);
    }
    return [...groups.entries()];
  }, [filtered]);

  const selectedItems = useMemo(() => {
    if (!selected) return [];
    const byId = new Map(items.map((item) => [item.id, item]));
    return selected.itemIds.flatMap((id) => {
      const item = byId.get(id);
      return item ? [item] : [];
    });
  }, [items, selected]);

  if (selected) {
    return (
      <div className="mx-auto max-w-3xl pb-16" data-signe-index-sign={selected.normalized}>
        <button
          type="button"
          onClick={() => onSelectSign(undefined)}
          className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-fg"
        >
          <ArrowLeft className="size-3.5" aria-hidden /> Tous les signes
        </button>
        <h1 className="mt-4 font-display text-3xl font-medium">{selected.label}</h1>
        <p className="mt-1 text-sm text-muted">
          {selectedItems.length} fiche{selectedItems.length > 1 ? "s" : ""} du livre porte
          {selectedItems.length > 1 ? "nt" : ""} ce signe.
        </p>
        <ul className="mt-5 space-y-2">
          {selectedItems.map((item) => {
            const chapter = chapterOf(item.id);
            const mastered = progress.mastered.includes(item.id);
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onOpenFiche(item.id)}
                  className="optimus-card flex w-full items-center gap-3 p-4 text-left transition-colors hover:bg-secondary/40"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <ChapterIcon icon={chapter?.icon ?? "BookOpen"} className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-base font-medium">{item.disease}</span>
                    <span className="mt-0.5 block truncate text-xs text-muted">{chapter?.title}</span>
                  </span>
                  <MasteryDot mastered={mastered} />
                  <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
        <p className="mt-4 text-[11px] leading-relaxed text-muted">
          Un signe n'est jamais pathognomonique à lui seul : recoupez avec le terrain, la
          chronologie et les autres signes de la fiche.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl pb-16" data-signe-index="all">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-fg">
        <ArrowLeft className="size-3.5" aria-hidden /> Le livre
      </button>
      <h1 className="mt-4 font-display text-3xl font-medium">L'index des signes</h1>
      <p className="mt-1 text-sm text-muted">
        {signIndex.length} signes distincts. Cliquez sur un signe pour voir les syndromes qui le
        portent.
      </p>

      <label className="mt-4 flex items-center gap-2 rounded-[var(--radius-md)] border border-border bg-card px-3 py-2.5 shadow-[var(--shadow-border)]">
        <Search className="size-4 text-muted" aria-hidden />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Filtrer les signes (ictère, souffle, purpura…)"
          className="w-full bg-transparent text-sm outline-none placeholder:text-muted/70"
          aria-label="Filtrer l'index des signes"
        />
      </label>
      <p className="mt-2 text-xs text-muted">
        {filtered.length} signe{filtered.length > 1 ? "s" : ""}
      </p>

      <div className="mt-3 space-y-5">
        {byLetter.map(([letter, entries]) => (
          <section key={letter} aria-label={`Signes en ${letter}`}>
            <h2 className="sticky top-14 z-10 mb-1 rounded bg-bg/85 px-1 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-accent backdrop-blur">
              {letter}
            </h2>
            <ul className="divide-y divide-border/60 overflow-hidden rounded-[var(--radius-md)] border border-border bg-card">
              {entries.map((entry) => (
                <li key={entry.normalized}>
                  <button
                    type="button"
                    onClick={() => onSelectSign(entry.label)}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-secondary/40"
                  >
                    <span className="min-w-0 flex-1 text-sm">{entry.label}</span>
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] tabular-nums text-muted">
                      {entry.itemIds.length}
                    </span>
                    <ChevronRight className="size-3.5 text-muted" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {filtered.length === 0 ? (
        <p className="optimus-card mt-4 p-5 text-sm text-muted">Aucun signe ne correspond à « {query} ».</p>
      ) : null}
    </div>
  );
}

/** Rappel visuel des chapitres (utilisé par la page d'entraînement). */
export function chapterFilters(progress: SignesProgress, items: readonly SigneItem[]) {
  return CHAPTERS.map((chapter) => {
    const present = chapter.ids.filter((id) => items.some((item) => item.id === id));
    return { chapter, counters: countersFor(progress, present) };
  });
}
