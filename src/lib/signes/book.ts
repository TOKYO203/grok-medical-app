import chaptersData from "@/content/data/signes/chapters.json";
import type { SigneItem } from "@/core/signes/types";

/**
 * LE LIVRE — sommaire et index.
 *
 * Le contenu éditorial vit dans `private/content/signes/` (premium). Ce module
 * ne manipule que la TABLE DES MATIÈRES (`src/content/data/signes/chapters.json`,
 * publique : identifiants, titres de chapitres, aucune donnée médicale) et des
 * fonctions PURES de recherche/regroupement appliquées au catalogue chargé.
 *
 * Un chapitre n'est pas un dossier : c'est une liste d'identifiants. Chaque
 * fiche appartient à exactement un chapitre — propriété verrouillée par
 * `scripts/signes-book.test.mjs`.
 */

export type SigneChapter = {
  id: string;
  order: number;
  icon: string;
  title: string;
  subtitle: string;
  description: string;
  ids: string[];
};

const RAW = chaptersData as { schemaVersion: number; chapters: SigneChapter[] };

export const CHAPTERS: SigneChapter[] = [...RAW.chapters].sort((a, b) => a.order - b.order);

export const CHAPTER_BY_ID = new Map(CHAPTERS.map((chapter) => [chapter.id, chapter]));

const CHAPTER_OF_ITEM = new Map<string, SigneChapter>();
for (const chapter of CHAPTERS) {
  for (const id of chapter.ids) CHAPTER_OF_ITEM.set(id, chapter);
}

export function getChapter(id: string | undefined | null): SigneChapter | undefined {
  return id ? CHAPTER_BY_ID.get(id) : undefined;
}

export function chapterOf(itemId: string): SigneChapter | undefined {
  return CHAPTER_OF_ITEM.get(itemId);
}

/** Nombre de fiches d'un chapitre réellement présentes dans le catalogue. */
export function chapterItems(items: readonly SigneItem[], chapterId: string): SigneItem[] {
  const chapter = CHAPTER_BY_ID.get(chapterId);
  if (!chapter) return [];
  const byId = new Map(items.map((item) => [item.id, item]));
  return chapter.ids.flatMap((id) => {
    const item = byId.get(id);
    return item ? [item] : [];
  });
}

/** Ordre éditorial du livre : chapitre, puis position dans le chapitre. */
export function bookOrder(items: readonly SigneItem[]): SigneItem[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  return CHAPTERS.flatMap((chapter) =>
    chapter.ids.flatMap((id) => {
      const item = byId.get(id);
      return item ? [item] : [];
    }),
  );
}

export function chapterNumber(chapterId: string): number {
  return CHAPTER_BY_ID.get(chapterId)?.order ?? 0;
}

/** Numéro de la fiche dans le livre (1 = première fiche du chapitre 1). */
export function ficheNumber(items: readonly SigneItem[], itemId: string): number {
  return bookOrder(items).findIndex((item) => item.id === itemId) + 1;
}

/** Retire les accents et la casse : « Ictère » et « ictere » se rejoignent. */
export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export type SignIndexEntry = {
  /** Libellé affiché (première occurrence rencontrée). */
  label: string;
  normalized: string;
  /** Fiches qui portent ce signe, dans l'ordre du livre. */
  itemIds: string[];
};

/**
 * Index alphabétique des signes : c'est la porte d'entrée « j'ai vu ce signe,
 * qu'est-ce que ça peut être ? » — le raisonnement inverse du livre.
 *
 * Les libellés sont regroupés sans tenir compte des accents/casse. L'ordre des
 * fiches suit le sommaire, pour que l'index raconte la même histoire que le
 * livre.
 */
export function buildSignIndex(items: readonly SigneItem[]): SignIndexEntry[] {
  const ordered = bookOrder(items);
  const byNormalized = new Map<string, SignIndexEntry>();

  for (const item of ordered) {
    for (const sign of item.signs) {
      const normalized = normalizeText(sign);
      if (!normalized) continue;
      const existing = byNormalized.get(normalized);
      if (existing) {
        if (!existing.itemIds.includes(item.id)) existing.itemIds.push(item.id);
      } else {
        byNormalized.set(normalized, { label: sign, normalized, itemIds: [item.id] });
      }
    }
  }

  return [...byNormalized.values()].sort((a, b) => a.label.localeCompare(b.label, "fr"));
}

/** Recherche plein texte sur le nom, les signes, le cas et l'explication. */
export function searchItems(items: readonly SigneItem[], query: string): SigneItem[] {
  const needle = normalizeText(query);
  if (!needle) return [];
  return bookOrder(items).filter((item) => {
    const haystack = normalizeText(
      [item.disease, ...item.signs, item.clinicalCase, item.explanation ?? ""].join(" "),
    );
    return haystack.includes(needle);
  });
}

/** Index alphabétique filtré (recherche d'un signe). */
export function searchSignIndex(entries: readonly SignIndexEntry[], query: string): SignIndexEntry[] {
  const needle = normalizeText(query);
  if (!needle) return [...entries];
  return entries.filter(
    (entry) => entry.normalized.includes(needle) || normalizeText(entry.label).includes(needle),
  );
}

/**
 * « Fiche du jour » : déterministe pour une date donnée (aucun tirage aléatoire
 * côté serveur, donc le même jour montre la même fiche à tout le monde).
 */
export function ficheOfTheDay(items: readonly SigneItem[], dayKey: string): SigneItem | undefined {
  const ordered = bookOrder(items);
  if (ordered.length === 0) return undefined;
  let hash = 0;
  for (const char of dayKey) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return ordered[hash % ordered.length];
}

/** Chapitre d'une fiche, avec repli pour une fiche non encore classée. */
export function chapterLabelOf(itemId: string): string {
  return chapterOf(itemId)?.title ?? "Hors sommaire";
}
