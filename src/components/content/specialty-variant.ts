/**
 * Variation déterministe des couvertures de contenu.
 *
 * Pourquoi ce module existe : toutes les cartes d'une même spécialité
 * affichaient la même tuile au pixel près — trois cartes voisines se lisaient
 * comme un seul motif répété. On introduit donc une variation *discrète* de la
 * couverture (miroir, décalage borné du groupe, opacité du fond).
 *
 * Contrat :
 *  - **déterministe** : la variation est un hash pur du seed (FNV-1a 32 bits),
 *    donc identique au rendu serveur et au rendu client — aucun `Math.random`,
 *    aucun index de tableau instable, aucun état ;
 *  - **bornée** : le décalage reste ≤ 1,5 px et le miroir s'applique dans un
 *    cadre `overflow: hidden` de la tuile — aucun débordement à 390 px ;
 *  - **discrète** : l'opacité du fond décoratif ne descend pas sous 0,9 et le
 *    glyphe (emoji / icône) n'est jamais altéré.
 *
 * La logique est isolée du composant React pour rester testable sans JSX
 * (`specialty-variant.test.ts`, node --experimental-strip-types).
 */

export type SpecialtyCoverSeed = string | number | null | undefined;

/** Motif décoratif de fond — quatre géométries asymétriques distinctes. */
export type SpecialtyCoverMotif = 0 | 1 | 2 | 3;

/**
 * Banque d'illustrations éditoriales. Quinze dessins couvrent tout le
 * catalogue : dix spécialités cliniques, une fiche générique, puis les quatre
 * natures de contenu qui ne se lisent pas comme une spécialité (module de
 * lecture, cas clinique, démarche diagnostique, outil clinique).
 */
export type SpecialtyVariant =
  | "cardio"
  | "pneumo"
  | "infectio"
  | "gyn-obs"
  | "pediatrie"
  | "neuro"
  | "nephro"
  | "digestif"
  | "uro"
  | "sante-publique"
  | "generique"
  | "lecture"
  | "cas"
  | "demarche"
  | "outil";

/** Les quinze variantes, dans l'ordre éditorial de la banque. */
export const SPECIALTY_VARIANTS: readonly SpecialtyVariant[] = [
  "cardio",
  "pneumo",
  "infectio",
  "gyn-obs",
  "pediatrie",
  "neuro",
  "nephro",
  "digestif",
  "uro",
  "sante-publique",
  "generique",
  "lecture",
  "cas",
  "demarche",
  "outil",
] as const;

export type SpecialtyCoverVariant = {
  /** Géométrie du motif : deux cartes voisines n'en partagent pas une. */
  motif: SpecialtyCoverMotif;
  /** Miroir horizontal du groupe d'illustration (une carte sur deux). */
  mirrored: boolean;
  /** Décalage horizontal borné du groupe d'illustration, en pixels CSS. */
  offsetX: number;
  /** Décalage vertical borné du groupe d'illustration, en pixels CSS. */
  offsetY: number;
  /** Opacité du fond décoratif : 1 ou 0,9 (jamais en dessous). */
  backdropOpacity: number;
};

/**
 * Décalages autorisés. Volontairement minuscules : la tuile fait 44 px et son
 * cadre est en `overflow: hidden`, un décalage plus grand rognerait le motif.
 */
const OFFSETS = [-1.5, 0, 1.5] as const;

const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/**
 * Hash FNV-1a 32 bits du seed. Stable entre SSR et client, insensible à l'ordre
 * d'affichage, et sans dépendance à une horloge ou à un générateur aléatoire.
 */
export function hashCoverSeed(seed: SpecialtyCoverSeed): number {
  const raw = seed === null || seed === undefined ? "" : String(seed);
  let hash = FNV_OFFSET_BASIS;
  for (let index = 0; index < raw.length; index += 1) {
    hash ^= raw.charCodeAt(index);
    // `Math.imul` évite la perte de précision d'une multiplication 32 bits.
    hash = Math.imul(hash, FNV_PRIME);
  }
  return hash >>> 0;
}

/**
 * Variation de couverture dérivée du seed. Les quatre champs sont lus sur des
 * bits distincts du même hash pour qu'ils varient indépendamment (le motif
 * seul ne doit pas décider du miroir, sinon la moitié des cartes resteraient
 * identiques).
 */
export function coverVariant(seed: SpecialtyCoverSeed): SpecialtyCoverVariant {
  const hash = hashCoverSeed(seed);
  return {
    motif: (hash % 4) as SpecialtyCoverMotif,
    mirrored: ((hash >>> 2) & 1) === 1,
    offsetX: OFFSETS[(hash >>> 3) % OFFSETS.length],
    offsetY: OFFSETS[(hash >>> 5) % OFFSETS.length],
    backdropOpacity: ((hash >>> 7) & 1) === 1 ? 0.9 : 1,
  };
}

/**
 * Transform CSS du groupe d'illustration. Le miroir est appliqué au seul motif
 * décoratif (pas au glyphe) ; le décalage est en pixels, jamais en pourcentage,
 * pour rester borné quelle que soit la taille de la tuile.
 */
export function coverTransform(variant: SpecialtyCoverVariant): string {
  const mirror = variant.mirrored ? " scaleX(-1)" : "";
  return `translate(${variant.offsetX}px, ${variant.offsetY}px)${mirror}`;
}

/* ═══════════ BANQUE D'ILLUSTRATIONS ═══════════ */

/**
 * Mots-clés d'appariement, en minuscules SANS ACCENT (la normalisation est
 * faite par `foldLabel`). L'ordre de la table est significatif DANS un même
 * segment : « Hépato-Gastro-Entérologie » doit tomber sur le digestif, pas sur
 * un mot plus général.
 */
const SPECIALTY_KEYWORDS: readonly {
  variant: SpecialtyVariant;
  matches: readonly string[];
}[] = [
  { variant: "cardio", matches: ["cardio"] },
  { variant: "pneumo", matches: ["pneumo", "pulmon", "respirat"] },
  {
    variant: "gyn-obs",
    matches: ["gyneco", "gyneco-obstetr", "obstetr", "maternit", "grossess"],
  },
  { variant: "pediatrie", matches: ["pediatr", "neonat"] },
  { variant: "neuro", matches: ["neuro"] },
  { variant: "nephro", matches: ["nephro", "renal", "rein", "dialys"] },
  {
    variant: "digestif",
    matches: ["gastro", "hepato", "hepat", "digest", "visceral", "intestin", "foie"],
  },
  { variant: "uro", matches: ["uro", "prostat", "vessie"] },
  {
    variant: "infectio",
    matches: ["infectio", "virol", "parasit", "mycobact", "tropical", "palud"],
  },
  {
    variant: "sante-publique",
    matches: ["sante-publique", "sante publique", "epidemio", "prevention", "communautaire"],
  },
];

/** Séparateurs des spécialités COMPOSITES (« Néphrologie / Urologie »). */
const VARIANT_SEPARATORS = /\s*(?:\/|·|\||,|;)\s*/;

/** Minuscules sans accent — même repli que `specialty-label`, mais local au module. */
function foldLabel(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Illustration d'une spécialité du catalogue.
 *
 * Une spécialité COMPOSITE est résolue sur son PREMIER segment reconnu :
 * « Néphrologie / Urologie » donne `nephro`, « Pneumologie / Cardiologie »
 * donne `pneumo`. Une valeur inconnue (ou vide) ne fabrique jamais une
 * spécialité : elle retombe sur la fiche `generique`.
 */
export function specialtyToVariant(raw: SpecialtyCoverSeed): SpecialtyVariant {
  const label = raw === null || raw === undefined ? "" : String(raw).trim();
  if (!label) return "generique";

  for (const segment of foldLabel(label).split(VARIANT_SEPARATORS)) {
    for (const entry of SPECIALTY_KEYWORDS) {
      if (entry.matches.some((keyword) => segment.includes(keyword))) return entry.variant;
    }
  }
  return "generique";
}

/**
 * Illustration d'une NATURE de contenu, quand la spécialité ne dessine rien de
 * distinctif (outils, contenus importés, spécialités hors banque).
 */
export function contentTypeToVariant(raw: SpecialtyCoverSeed): SpecialtyVariant {
  const kind = raw === null || raw === undefined ? "" : String(raw).trim().toLowerCase();
  switch (kind) {
    case "deck":
    case "module":
    case "lecture":
      return "lecture";
    case "case":
    case "cas":
      return "cas";
    case "diagnostic":
    case "demarche":
    case "démarche":
      return "demarche";
    case "tool":
    case "outil":
      return "outil";
    default:
      return "generique";
  }
}

/**
 * Variante de couverture d'un contenu : la SPÉCIALITÉ prime, la NATURE prend le
 * relais quand la spécialité n'a pas d'illustration propre. Une seule règle,
 * partagée par la carte et le test, donc aucune divergence d'écran.
 */
export function resolveCoverVariant(
  specialty: SpecialtyCoverSeed,
  kind: SpecialtyCoverSeed,
): SpecialtyVariant {
  const bySpecialty = specialtyToVariant(specialty);
  return bySpecialty === "generique" ? contentTypeToVariant(kind) : bySpecialty;
}

/** Garde de type pour les attributs `data-*` et les tests de rendu. */
export function isSpecialtyVariant(value: unknown): value is SpecialtyVariant {
  return typeof value === "string" && (SPECIALTY_VARIANTS as readonly string[]).includes(value);
}
