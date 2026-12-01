/**
 * Context & Memory Manager — noyau déterministe pour DSH Medical Studio.
 *
 * Le plugin `@local/dsh-medical-studio` ne fournit aujourd'hui ni mémoire de
 * session bornée ni planification de contexte : chaque preset repart du prompt.
 * Ce module apporte le noyau testable, sans dépendance DSH ni DOM :
 *
 * - mémoire hiérarchisée (fait / décision / contrainte / tâche) avec TTL ;
 * - déduplication normalisée et éviction priorisée quand la capacité est atteinte ;
 * - budget de contexte en caractères, sélection priorité puis récence ;
 * - compactage (déduplication + purge des entrées expirées) ;
 * - refus des textes ressemblant à un secret (jamais stockés ni affichés).
 *
 * Le branchement hôte (persistance durable, injection dans le prompt) reste à
 * faire : aucune API DSH de stockage n'existe dans le plugin actuel.
 */

export type MemoryKind = "fact" | "decision" | "constraint" | "task";

/** 0 = détail oubliable, 3 = contrainte ou décision structurante. */
export type MemoryPriority = 0 | 1 | 2 | 3;

export type MemoryEntry = {
  id: string;
  kind: MemoryKind;
  text: string;
  priority: MemoryPriority;
  createdAt: number;
  /** `null` = pas d'expiration. */
  expiresAt: number | null;
  source: string | null;
};

export type MemoryInput = {
  kind: MemoryKind;
  text: string;
  priority?: number;
  /** Durée de vie en millisecondes ; absente ou invalide = permanente. */
  ttlMs?: number;
  source?: string;
};

export type MemoryAddResult =
  | { added: true; entry: MemoryEntry; evicted: MemoryEntry[] }
  | { added: false; reason: "empty" }
  | { added: false; reason: "secret" }
  | { added: false; reason: "duplicate"; existing: MemoryEntry };

export type MemoryStore = {
  add(input: MemoryInput): MemoryAddResult;
  remove(id: string): boolean;
  list(): MemoryEntry[];
  size(): number;
  purgeExpired(at?: number): number;
  snapshot(): MemoryEntry[];
};

export type MemoryStoreOptions = {
  now?: () => number;
  maxEntries?: number;
};

export type ContextPlan = {
  selected: MemoryEntry[];
  /** Entrées écartées faute de budget (les expirées ne sont pas sélectionnées). */
  dropped: MemoryEntry[];
  usedChars: number;
  truncated: boolean;
};

const SECRET_PATTERNS: readonly RegExp[] = [
  /-----BEGIN [A-Z ]+PRIVATE KEY-----/,
  /\bsk-[A-Za-z0-9_-]{16,}\b/,
  /\b(?:api[_-]?key|access[_-]?token|client[_-]?secret|password)\s*[:=]\s*\S{8,}/i,
];

export function looksLikeSecret(text: string): boolean {
  return SECRET_PATTERNS.some((pattern) => pattern.test(text));
}

export function normalizeMemoryText(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

function normalizeKey(text: string): string {
  return normalizeMemoryText(text).toLowerCase();
}

function toPriority(value: number): MemoryPriority {
  if (!Number.isFinite(value)) return 1;
  const rounded = Math.round(value);
  if (rounded <= 0) return 0;
  if (rounded >= 3) return 3;
  return rounded === 1 ? 1 : 2;
}

export function isExpired(entry: MemoryEntry, at: number = Date.now()): boolean {
  return entry.expiresAt !== null && entry.expiresAt <= at;
}

/** Ordre d'éviction : priorité la plus basse, puis la plus ancienne. */
function evictionOrder(a: MemoryEntry, b: MemoryEntry): number {
  if (a.priority !== b.priority) return a.priority - b.priority;
  if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Ordre de préférence : priorité haute, puis la plus récente. */
function preferenceOrder(a: MemoryEntry, b: MemoryEntry): number {
  if (a.priority !== b.priority) return b.priority - a.priority;
  if (a.createdAt !== b.createdAt) return b.createdAt - a.createdAt;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function createMemoryStore(options: MemoryStoreOptions = {}): MemoryStore {
  const now = options.now ?? Date.now;
  const maxEntries = Math.max(1, Math.floor(options.maxEntries ?? 200));
  let entries: MemoryEntry[] = [];
  let counter = 0;

  function purgeExpired(at: number = now()): number {
    const before = entries.length;
    entries = entries.filter((entry) => !isExpired(entry, at));
    return before - entries.length;
  }

  function add(input: MemoryInput): MemoryAddResult {
    const text = normalizeMemoryText(input.text ?? "");
    if (text === "") return { added: false, reason: "empty" };
    if (looksLikeSecret(text)) return { added: false, reason: "secret" };

    const at = now();
    purgeExpired(at);
    const key = normalizeKey(text);
    const existing = entries.find((entry) => normalizeKey(entry.text) === key);
    if (existing !== undefined) return { added: false, reason: "duplicate", existing };

    const ttlMs =
      typeof input.ttlMs === "number" && Number.isFinite(input.ttlMs) && input.ttlMs > 0
        ? input.ttlMs
        : null;
    const entry: MemoryEntry = {
      id: `mem-${at}-${counter}`,
      kind: input.kind,
      text,
      priority: toPriority(typeof input.priority === "number" ? input.priority : 1),
      createdAt: at,
      expiresAt: ttlMs === null ? null : at + ttlMs,
      source:
        typeof input.source === "string" && input.source.trim() !== "" ? input.source.trim() : null,
    };
    counter += 1;
    entries.push(entry);

    const evicted: MemoryEntry[] = [];
    while (entries.length > maxEntries) {
      const victim = [...entries].sort(evictionOrder)[0];
      entries = entries.filter((candidate) => candidate.id !== victim.id);
      evicted.push(victim);
    }
    return { added: true, entry, evicted };
  }

  function remove(id: string): boolean {
    const before = entries.length;
    entries = entries.filter((entry) => entry.id !== id);
    return entries.length !== before;
  }

  function list(): MemoryEntry[] {
    return entries.slice();
  }

  function size(): number {
    return entries.length;
  }

  function snapshot(): MemoryEntry[] {
    return entries.map((entry) => ({ ...entry }));
  }

  return { add, remove, list, size, purgeExpired, snapshot };
}

/**
 * Sélectionne les entrées qui tiennent dans un budget de caractères.
 * Les entrées expirées sont ignorées ; l'ordre est priorité puis récence.
 */
export function planContext(
  entries: readonly MemoryEntry[],
  options: { maxChars: number; now?: number },
): ContextPlan {
  const at = options.now ?? Date.now();
  const maxChars = Math.max(0, Math.floor(options.maxChars));
  const live = entries.filter((entry) => !isExpired(entry, at)).sort(preferenceOrder);
  const selected: MemoryEntry[] = [];
  const dropped: MemoryEntry[] = [];
  let usedChars = 0;
  for (const entry of live) {
    const cost = entry.text.length;
    if (usedChars + cost > maxChars) {
      dropped.push(entry);
      continue;
    }
    selected.push(entry);
    usedChars += cost;
  }
  return { selected, dropped, usedChars, truncated: dropped.length > 0 };
}

/**
 * Compacte la mémoire : purge les entrées expirées, déduplique sur le texte
 * normalisé en gardant la meilleure priorité, puis borne le nombre d'entrées.
 */
export function compactEntries(
  entries: readonly MemoryEntry[],
  options: { now?: number; maxEntries: number },
): MemoryEntry[] {
  const at = options.now ?? Date.now();
  const maxEntries = Math.max(0, Math.floor(options.maxEntries));
  const live = entries.filter((entry) => !isExpired(entry, at)).sort(preferenceOrder);
  const byKey = new Map<string, MemoryEntry>();
  for (const entry of live) {
    const key = normalizeKey(entry.text);
    if (!byKey.has(key)) byKey.set(key, entry);
  }
  return [...byKey.values()].sort(preferenceOrder).slice(0, maxEntries);
}

/** Rend le contexte sélectionné sous forme de lignes prêtes à injecter. */
export function formatContextLines(entries: readonly MemoryEntry[]): string[] {
  return entries.map((entry) => `- (${entry.kind}) ${entry.text}`);
}
