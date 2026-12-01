/**
 * Sommaire et numérotation d'une fiche — logique PURE (aucun React, aucun DOM).
 *
 * Trois contrats, verrouillés par `fiche-outline.test.ts` :
 *  1. la numérotation romaine (I., II., III.) est GÉNÉRÉE au rendu depuis
 *     l'index de la section, jamais stockée dans le contenu ;
 *  2. un titre qui porte déjà son numéro (« II. Signes cliniques ») n'est pas
 *     renuméroté, sinon l'écran afficherait « I. II. Signes cliniques » ;
 *  3. chaque section reçoit une ancre DOM stable et UNIQUE, dérivée de son
 *     `id` : c'est la cible du sommaire sticky et du lien profond `#…`.
 *
 * Le module est volontairement sans import : il est testable par
 * `node --experimental-strip-types --test` sans résolution d'alias `@/`.
 */

/** Ce que le sommaire a besoin de connaître d'une section (sous-ensemble de `FicheSection`). */
export type FicheOutlineSection = {
  id: string;
  title: string;
  summary?: string;
};

export type FicheOutlineEntry = {
  /** `id` d'origine de la section — c'est lui que porte `data-demarche-section`. */
  id: string;
  /** Rang 0-based dans la fiche. */
  index: number;
  /** Numéro romain généré, `null` quand le titre porte déjà le sien. */
  number: string | null;
  /** Titre affichable, débarrassé d'un éventuel numéro stocké en dur. */
  title: string;
  /** Libellé complet (numéro généré + titre) — calculé, jamais persisté. */
  heading: string;
  /** Ancre DOM unique, préfixée pour ne pas heurter les autres `id` de la page. */
  anchor: string;
  summary?: string;
};

/** Préfixe des ancres : évite toute collision avec les `id` de la coquille. */
export const FICHE_ANCHOR_PREFIX = "fiche-section-";

const ROMAN_STEPS: readonly (readonly [number, string])[] = [
  [100, "C"],
  [90, "XC"],
  [50, "L"],
  [40, "XL"],
  [10, "X"],
  [9, "IX"],
  [5, "V"],
  [4, "IV"],
  [1, "I"],
];

/**
 * Numéral romain d'un entier 1–399 (au-delà, on rend le nombre : une fiche
 * n'aura jamais 400 sections, et une chaîne vide serait pire qu'un chiffre).
 */
export function romanNumeral(value: number): string {
  if (!Number.isInteger(value) || value < 1 || value > 399) return String(value);
  let rest = value;
  let out = "";
  for (const [amount, glyph] of ROMAN_STEPS) {
    while (rest >= amount) {
      out += glyph;
      rest -= amount;
    }
  }
  return out;
}

/**
 * Numéro écrit en dur en tête de titre. On n'accepte QUE les formes employées
 * par le corpus (`I.`, `II —`, `3)`, `4 -`) : le séparateur est obligatoire et
 * doit être suivi d'un espace, ce qui laisse intact un titre comme « 3 E » ou
 * « V.2 ».
 */
const LEADING_ROMAN = /^([IVXLCDM]{1,6})\s*[.)\-–—:]\s+/;
const LEADING_ARABIC = /^(\d{1,2})\s*[.)\-–—:]\s+/;

/**
 * Sépare un éventuel numéro de tête du titre réel.
 * `number` vaut `null` quand le titre n'est pas numéroté (cas normal).
 */
export function splitSectionTitle(title: string): { number: string | null; title: string } {
  const trimmed = title.trim();
  const roman = LEADING_ROMAN.exec(trimmed);
  if (roman) {
    return { number: roman[1] ?? null, title: trimmed.slice(roman[0].length).trim() };
  }
  const arabic = LEADING_ARABIC.exec(trimmed);
  if (arabic) {
    return { number: arabic[1] ?? null, title: trimmed.slice(arabic[0].length).trim() };
  }
  return { number: null, title: trimmed };
}

/** Minuscules sans diacritiques — « Épidémiologie » → « epidemiologie ». */
function fold(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function slugifySectionId(id: string): string {
  const slug = fold(id)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "section";
}

/**
 * Sommaire d'une fiche : une entrée par section, dans l'ordre du contenu.
 * Les ancres sont dédupliquées (`…-2`, `…-3`) pour rester valides même si
 * deux sections partagent le même `id` après normalisation.
 */
export function buildFicheOutline(
  sections: readonly FicheOutlineSection[],
): FicheOutlineEntry[] {
  const used = new Map<string, number>();

  return sections.map((section, index) => {
    const base = FICHE_ANCHOR_PREFIX + slugifySectionId(section.id);
    const seen = used.get(base) ?? 0;
    used.set(base, seen + 1);

    const split = splitSectionTitle(section.title);
    const number = split.number === null ? romanNumeral(index + 1) : null;
    // A title that already carries its number keeps it verbatim; only an
    // unnumbered title receives the generated roman numeral.
    const heading = split.number === null ? `${number}. ${split.title}` : section.title.trim();

    const entry: FicheOutlineEntry = {
      id: section.id,
      index,
      number,
      title: split.title,
      heading,
      anchor: seen === 0 ? base : `${base}-${seen + 1}`,
    };
    if (section.summary !== undefined) entry.summary = section.summary;
    return entry;
  });
}
