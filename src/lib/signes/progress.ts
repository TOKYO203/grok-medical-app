/**
 * Progression du livre « Signes & Syndromes » — 100 % locale (localStorage).
 *
 * Aucune donnée médicale ici : uniquement des identifiants de fiches, un score,
 * une série et des badges. Le contenu reste côté serveur (premium) ; la
 * progression n'est donc jamais uploadée.
 *
 * Le store est un petit observable pour `useSyncExternalStore` :
 *   • à l'hydratation, le serveur rend `EMPTY` (même valeur que le client) ;
 *   • le premier abonnement lit le localStorage puis notifie → aucun mismatch.
 */

const STORAGE_ID = "signes-book-v1";

export type SignesProgress = {
  version: 1;
  /** Fiches ouvertes (en mode Livre ou Entraînement). */
  seen: string[];
  /** Fiches réussies au moins une fois. */
  mastered: string[];
  attempts: number;
  correct: number;
  /** Réponses justes consécutives. */
  streak: number;
  bestStreak: number;
  xp: number;
  bookmarks: string[];
  lastPlayedOn: string;
  updatedAt: string;
};

export const EMPTY_PROGRESS: SignesProgress = {
  version: 1,
  seen: [],
  mastered: [],
  attempts: 0,
  correct: 0,
  streak: 0,
  bestStreak: 0,
  xp: 0,
  bookmarks: [],
  lastPlayedOn: "",
  updatedAt: "",
};

function todayKey(now = new Date()): string {
  const year = now.getFullYear();
  const month = `${now.getMonth() + 1}`.padStart(2, "0");
  const day = `${now.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function readProgress(): SignesProgress {
  if (typeof window === "undefined") return EMPTY_PROGRESS;
  try {
    const raw = window.localStorage.getItem(STORAGE_ID);
    if (!raw) return EMPTY_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<SignesProgress>;
    if (!parsed || typeof parsed !== "object") return EMPTY_PROGRESS;
    return {
      ...EMPTY_PROGRESS,
      ...parsed,
      version: 1,
      seen: Array.isArray(parsed.seen) ? parsed.seen : [],
      mastered: Array.isArray(parsed.mastered) ? parsed.mastered : [],
      bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
      attempts: Number.isFinite(parsed.attempts) ? Number(parsed.attempts) : 0,
      correct: Number.isFinite(parsed.correct) ? Number(parsed.correct) : 0,
      streak: Number.isFinite(parsed.streak) ? Number(parsed.streak) : 0,
      bestStreak: Number.isFinite(parsed.bestStreak) ? Number(parsed.bestStreak) : 0,
      xp: Number.isFinite(parsed.xp) ? Number(parsed.xp) : 0,
    };
  } catch {
    return EMPTY_PROGRESS;
  }
}

let state: SignesProgress = EMPTY_PROGRESS;
let hydrated = false;
const listeners = new Set<() => void>();

function hydrate(): void {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  const stored = readProgress();
  if (stored !== EMPTY_PROGRESS) state = stored;
}

function commit(next: SignesProgress): void {
  state = next;
  try {
    window.localStorage.setItem(STORAGE_ID, JSON.stringify(next));
  } catch {
    /* quota / navigation privée : la session reste utilisable en mémoire */
  }
  for (const listener of listeners) listener();
}

export function subscribeProgress(listener: () => void): () => void {
  hydrate();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getProgressSnapshot(): SignesProgress {
  return state;
}

/** Valeur rendue côté serveur ET au tout premier rendu client (hydratation). */
export function getProgressServerSnapshot(): SignesProgress {
  return EMPTY_PROGRESS;
}

/** Relit le stockage (utile au retour sur l'onglet). */
export function refreshProgress(): void {
  if (typeof window === "undefined") return;
  hydrated = false;
  hydrate();
  for (const listener of listeners) listener();
}

function withFiche(list: readonly string[], id: string): string[] {
  return list.includes(id) ? [...list] : [...list, id];
}

/** Marque une fiche comme « ouverte » (consultation du livre). */
export function markSeen(id: string): void {
  hydrate();
  if (state.seen.includes(id)) return;
  commit({ ...state, seen: withFiche(state.seen, id), updatedAt: new Date().toISOString() });
}

/** Résultat d'une réponse, calculé par une fonction PURE (testable). */
export function applyAnswer(
  previous: SignesProgress,
  input: { ficheId: string; correct: boolean; now?: Date },
): SignesProgress {
  const streak = input.correct ? previous.streak + 1 : 0;
  const xpGain = input.correct ? 10 + Math.min(streak, 5) * 2 : 2;
  return {
    ...previous,
    version: 1,
    seen: withFiche(previous.seen, input.ficheId),
    mastered: input.correct ? withFiche(previous.mastered, input.ficheId) : previous.mastered,
    attempts: previous.attempts + 1,
    correct: previous.correct + (input.correct ? 1 : 0),
    streak,
    bestStreak: Math.max(previous.bestStreak, streak),
    xp: previous.xp + xpGain,
    lastPlayedOn: todayKey(input.now ?? new Date()),
    updatedAt: (input.now ?? new Date()).toISOString(),
  };
}

/** Enregistre une réponse dans le store et notifie l'UI. */
export function recordAnswer(ficheId: string, correct: boolean): void {
  hydrate();
  commit(applyAnswer(state, { ficheId, correct }));
}

export function toggleBookmark(id: string): void {
  hydrate();
  const bookmarks = state.bookmarks.includes(id)
    ? state.bookmarks.filter((entry) => entry !== id)
    : [...state.bookmarks, id];
  commit({ ...state, bookmarks, updatedAt: new Date().toISOString() });
}

export function resetProgress(): void {
  hydrate();
  commit({ ...EMPTY_PROGRESS, updatedAt: new Date().toISOString() });
}

export type ProgressCounters = {
  seen: number;
  mastered: number;
  total: number;
  percent: number;
  attempts: number;
  successRate: number;
};

/** Compteurs d'un sous-ensemble de fiches (un chapitre, ou tout le livre). */
export function countersFor(progress: SignesProgress, ids: readonly string[]): ProgressCounters {
  const idSet = new Set(ids);
  const seen = progress.seen.filter((id) => idSet.has(id)).length;
  const mastered = progress.mastered.filter((id) => idSet.has(id)).length;
  return {
    seen,
    mastered,
    total: ids.length,
    percent: ids.length === 0 ? 0 : Math.round((mastered / ids.length) * 100),
    attempts: progress.attempts,
    successRate:
      progress.attempts === 0 ? 0 : Math.round((progress.correct / progress.attempts) * 100),
  };
}

export type BadgeDef = {
  id: string;
  label: string;
  description: string;
  /** Condition d'obtention, appliquée à la progression et au total de fiches. */
  earned: (progress: SignesProgress, total: number) => boolean;
};

export const BADGES: readonly BadgeDef[] = [
  {
    id: "first-page",
    label: "Première page",
    description: "Ouvrir sa première fiche du livre.",
    earned: (progress) => progress.seen.length >= 1,
  },
  {
    id: "curious",
    label: "Curieux",
    description: "Consulter 10 fiches.",
    earned: (progress) => progress.seen.length >= 10,
  },
  {
    id: "sans-faute",
    label: "Sans faute",
    description: "Enchaîner 5 bonnes déductions d'affilée.",
    earned: (progress) => progress.bestStreak >= 5,
  },
  {
    id: "deducteur",
    label: "Déducteur",
    description: "Réussir 20 fiches en entraînement.",
    earned: (progress) => progress.mastered.length >= 20,
  },
  {
    id: "explorateur",
    label: "Explorateur",
    description: "Parcourir la moitié du livre.",
    earned: (progress, total) => total > 0 && progress.seen.length >= Math.ceil(total / 2),
  },
  {
    id: "bibliophile",
    label: "Bibliophile",
    description: "Ouvrir toutes les fiches du livre.",
    earned: (progress, total) => total > 0 && progress.seen.length >= total,
  },
];

export function earnedBadges(progress: SignesProgress, total: number): BadgeDef[] {
  return BADGES.filter((badge) => badge.earned(progress, total));
}

export function levelForXp(xp: number): { level: number; current: number; next: number } {
  // 100 XP par niveau, croissance douce : le niveau raconte la régularité.
  const level = Math.floor(xp / 100) + 1;
  const current = xp % 100;
  return { level, current, next: 100 };
}
