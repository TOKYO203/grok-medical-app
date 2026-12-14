/**
 * BANQUE D'ILLUSTRATIONS DE SPÉCIALITÉ — clé de variante.
 *
 * Module PUR (aucun import, aucun JSX) : il est importé par le rendu
 * (`specialty-cover.tsx`) ET verrouillé par un test unitaire exécuté sous
 * `node --experimental-strip-types` — un fichier `.tsx` ne serait pas lisible
 * par ce moteur, d'où la séparation entre la DONNÉE de correspondance (ici) et
 * le DESSIN (là-bas).
 *
 * La correspondance est volontairement TOLÉRANTE : les libellés du catalogue
 * sont hétérogènes (« Cardiologie », « Urgences / Cardiologie », « gynéco »,
 * « Hépato-gastro-entérologie »), et une illustration manquante ne doit jamais
 * casser une carte — tout ce qui n'est pas reconnu retombe sur `generique`.
 *
 * ⚠️ EMPLACEMENT : la banque devait vivre dans `src/components/art/`, mais les
 * outils de cet agent ne peuvent pas créer de dossier (aucun shell, aucun
 * `mkdir`) : les trois fichiers du lot sont donc dans
 * `src/components/content/`, seul dossier existant qui les accueille sans
 * toucher à un chemin protégé. Un déplacement de dossier ne change aucun
 * import relatif interne — voir le rapport de mission.
 */

/** Les dix familles dessinées, les quatre motifs de TYPE de contenu, plus le repli neutre. */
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
  | "lecture"
  | "cas"
  | "demarche"
  | "outil"
  | "generique";

/** Toutes les variantes, dans l'ordre de la banque (utile aux tests). */
export const SPECIALTY_VARIANTS = [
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
  "lecture",
  "cas",
  "demarche",
  "outil",
  "generique",
] as const satisfies readonly SpecialtyVariant[];

/** Libellé court de chaque variante — sert au `<title>` accessible. */
export const SPECIALTY_VARIANT_LABEL: Record<SpecialtyVariant, string> = {
  cardio: "Cardiologie",
  pneumo: "Pneumologie",
  infectio: "Infectiologie",
  "gyn-obs": "Gynécologie-obstétrique",
  pediatrie: "Pédiatrie",
  neuro: "Neurologie",
  nephro: "Néphrologie",
  digestif: "Gastro-entérologie",
  uro: "Urologie",
  "sante-publique": "Santé publique",
  lecture: "Lecture guidée",
  cas: "Cas clinique",
  demarche: "Démarche clinique",
  outil: "Outils cliniques",
  generique: "Médecine",
};

type Rule = {
  variant: Exclude<SpecialtyVariant, "generique">;
  /** Fragments recherchés dans le libellé REPLIÉ (minuscules, sans accents). */
  matches: readonly string[];
};

/**
 * Ordre de résolution SIGNIFICATIF :
 *  - `gyn-obs` d'abord, car « Gynécologie-obstétrique » ne doit pas être
 *    captée par un motif plus large ;
 *  - `neuro` avant `uro` : « urologie » ne doit jamais finir en neurologie ;
 *  - `nephro` avant `uro` pour la même raison ;
 *  - tout ce qui n'est reconnu → `generique`.
 */
const RULES: readonly Rule[] = [
  {
    variant: "gyn-obs",
    matches: ["gyneco", "gyn-obs", "obstetri", "grossesse", "maternite", "perinatal"],
  },
  { variant: "pneumo", matches: ["pneumo", "pulmon", "respirato", "thorac"] },
  { variant: "cardio", matches: ["cardio", "vascul", "artere", "hypertens"] },
  { variant: "neuro", matches: ["neuro", "psychiatr", "cerebr"] },
  { variant: "nephro", matches: ["nephro", "renal", "rein", "dialyse"] },
  { variant: "uro", matches: ["urolog", "urinaire", "prostat", "vesic"] },
  { variant: "digestif", matches: ["gastro", "hepato", "digestif", "enterolog", "foie"] },
  { variant: "pediatrie", matches: ["pediatr", "neonat", "nourrisson"] },
  { variant: "infectio", matches: ["infectio", "parasito", "virolog", "bacterio", "mycobact"] },
  {
    variant: "sante-publique",
    matches: ["sante publique", "sante-publique", "epidemio", "prevention", "collectif"],
  },
];

/** Minuscules + accents retirés : « Pédiatrie » → « pediatrie ». */
function fold(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Variante d'illustration d'une spécialité.
 *
 * Insensible à la casse ET aux accents ; accepte les libellés composites du
 * catalogue (« Urgences / Cardiologie » → `cardio`). Une valeur absente, vide
 * ou inconnue retombe sur `generique` : la fonction ne lève jamais.
 */
export function specialtyToVariant(specialty?: string): SpecialtyVariant {
  if (!specialty) return "generique";
  const haystack = fold(specialty).replace(/\s+/g, " ").trim();
  if (!haystack) return "generique";

  for (const rule of RULES) {
    if (rule.matches.some((needle) => haystack.includes(needle))) return rule.variant;
  }
  return "generique";
}

/* ------------------------------------------------------------------------- */
/* MOTIFS DE TYPE DE CONTENU (lot 17, correctif du contrôle visuel Bibliothèque) */
/* ------------------------------------------------------------------------- */

/**
 * Motif d'illustration déduit du TYPE de contenu, quand aucune spécialité ne
 * peut décider du dessin.
 *
 * Raison d'être : trois cartes « Outils » de `/bibliotheque` portent la
 * pseudo-spécialité `"Outils"`, que `specialtyToVariant` ne reconnaît pas et
 * renvoie en `generique` — elles affichaient donc toutes les trois la même
 * illustration neutre (croix + lignes de manuel), effet « motif répété ».
 * Ce second axe donne à chaque type de contenu son propre dessin.
 *
 * Motifs reconnus (insensible à la casse ET aux accents) :
 *  - `module`, `lecture`, `chapitre`, `deck`      → `lecture`
 *  - `cas`, `cas-clinique`                         → `cas`
 *  - `demarche`, `diagnostic`                      → `demarche`
 *  - `outil`, `outils`, `tool`                     → `outil`
 *  - tout le reste (dont absence / chaîne vide)    → `generique`
 *
 * Les alias anglais (`deck`, `case`… ) sont acceptés parce que le catalogue
 * expose `ContentItem.kind` (`"deck" | "case" | "diagnostic" | "tool"`) et non
 * un libellé français : la carte appelle donc cette fonction avec `item.kind`.
 * Fonction pure, elle ne lève jamais.
 */
const CONTENT_RULES: readonly {
  variant: Extract<SpecialtyVariant, "lecture" | "cas" | "demarche" | "outil">;
  matches: readonly string[];
}[] = [
  // `demarche` avant `cas` : aucun recouvrement, mais l'ordre reste explicite.
  { variant: "demarche", matches: ["demarche", "diagnostic"] },
  { variant: "cas", matches: ["cas"] },
  { variant: "outil", matches: ["outil", "tool"] },
  { variant: "lecture", matches: ["module", "lecture", "chapitre", "deck"] },
];

/** Variante d'illustration d'un type de contenu (repli `generique`). */
export function contentTypeToVariant(type?: string): SpecialtyVariant {
  if (!type) return "generique";
  const haystack = fold(type).replace(/\s+/g, " ").trim();
  if (!haystack) return "generique";

  for (const rule of CONTENT_RULES) {
    if (rule.matches.some((needle) => haystack.includes(needle))) return rule.variant;
  }
  return "generique";
}
