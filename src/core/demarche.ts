/**
 * Domaine « Démarche enrichie » — contenu multi-format d'un chapitre
 * d'orientation diagnostique (pilote : Douleur thoracique).
 *
 * Trois vues partagent un même contenu :
 *  1. Fiche    → `sections` (accordéons) + `mnemonics`
 *  2. Flashcards → `flashcards` (Q/R)
 *  3. Mindmap  → `mindmap` (radial, zoom/pan)
 *
 * ⚠️ Ce domaine est ADDITIF : il ne remplace ni `DiagnosticCase` (le QCM de
 * `/demarche/$id`) ni `diagnostics.json`. Le lien entre les deux se fait par
 * `diagnosticId`, jamais par mutation du catalogue existant.
 */
import type { Source } from "@/core/types";

/* ═══════════ 1. ENCADRÉS TYPÉS ═══════════ */

/** Tons des encadrés de la fiche — mapping visuel dans `fiche-view.tsx`. */
export type CalloutTone = "urgence" | "prudence" | "reflexe" | "retenir" | "memo";

export const CALLOUT_TONES: readonly CalloutTone[] = [
  "urgence",
  "prudence",
  "reflexe",
  "retenir",
  "memo",
] as const;

/* ═══════════ 2. VUE FICHE ═══════════ */

export type FicheBlock =
  | { type: "paragraph"; text: string }
  | { type: "list"; items: string[] }
  | { type: "table"; columns: string[]; rows: string[][] }
  | { type: "callout"; tone: CalloutTone; title: string; text: string }
  | {
      type: "image";
      /** Chemin de l'actif : interne (`/content/images/...`) ou URL HTTPS distante. */
      src: string;
      /** Texte alternatif obligatoire (accessibilité WCAG). */
      alt: string;
      /** Légende pédagogique optionnelle. */
      caption?: string;
      /** Auteur ou source de l'image : attribution exigée par les licences libres. */
      credit: string;
      /** Licence courte, ex. « CC BY-SA 4.0 » ou « Domaine public ». */
      license: string;
      /** Page d'origine de l'image, vérifiable par l'utilisateur. */
      sourceUrl?: string;
    };

/**
 * Référence citée par une section précise (traçabilité éditoriale).
 * Volontairement plus légère que `Source` : une section renvoie à une source
 * déjà décrite en pied de fiche, elle n'a pas à la re-citer en entier.
 */
export type FicheSectionSource = {
  id: string;
  organization?: string;
  title: string;
  year?: number;
  url?: string;
};

export type FicheSection = {
  id: string;
  /** Titre affiché, ex. « I. Introduction ». */
  title: string;
  /** Chapeau optionnel (1 phrase) affiché sous le titre. */
  summary?: string;
  blocks: FicheBlock[];
  /** Sources mobilisées par cette section (affichées en pied de section). */
  sources?: FicheSectionSource[];
};

/** Moyen mnémotechnique (DANGER, T.O.R.A.C., 3 E, A.I.R.). */
export type Mnemonic = {
  id: string;
  /** Mot-clé déclencheur, ex. « DANGER ». */
  label: string;
  /** Phrase d'accroche optionnelle. */
  intro?: string;
  /** Chaque lettre et son contenu. */
  entries: { key: string; term: string }[];
  note?: string;
};

/* ═══════════ 3. VUE FLASHCARDS ═══════════ */

export type Flashcard = {
  id: string;
  /** Question posée au recto. */
  front: string;
  /** Réponse révélée au verso. */
  back: string;
  /** Étiquettes libres (urgence, piège, examens…). */
  tags?: string[];
};

/* ═══════════ 4. VUE MINDMAP ═══════════ */

export type MindmapLeaf = { id: string; label: string; detail?: string };

export type MindmapNode = {
  id: string;
  label: string;
  /** Ton repris des encadrés (surlignage de branche). */
  tone?: CalloutTone;
  detail?: string;
  leaves?: MindmapLeaf[];
};

export type MindmapBranch = {
  id: string;
  label: string;
  tone?: CalloutTone;
  /** Texte affiché au tap (panneau de détail). */
  detail: string;
  children: MindmapNode[];
};

export type Mindmap = {
  root: { id: string; label: string; detail: string };
  branches: MindmapBranch[];
};

/* ═══════════ 5. CONTENU COMPLET + INDEX ═══════════ */

/**
 * Drapeau rouge : un signe clinique et la conduite immédiate qu'il impose.
 * Volontairement limité à deux chaînes — le format est vérifié par
 * `scripts/content-quality-check.mjs` et rendu tel quel par `FicheView`.
 */
export type RedFlag = {
  /** Signe observé, formulé pour être reconnu au chevet. */
  sign: string;
  /** Conduite immédiate, sans posologie chiffrée. */
  action: string;
};

/**
 * Socle commun à tout contenu « fiche » : une démarche d'orientation
 * diagnostique (`DemarcheContent`) et une fiche de nosographie
 * (`PathologyContent`, cf. `@/core/pathology`) partagent exactement ces
 * champs — c'est ce qui permet aux trois vues (fiche, flashcards, carte
 * mentale) d'être rendues par les MÊMES composants.
 */
export type FicheContent = {
  schemaVersion: number;
  slug: string;
  title: string;
  subtitle: string;
  /** Objectif de concours, une phrase (affichée en tête de fiche). */
  objective: string;
  /**
   * Drapeaux rouges machine-lisibles : un signe et la conduite immédiate qu'il
   * impose. Exigés par le standard éditorial (`docs/STANDARD-FICHES-COMPLET.md`)
   * et affichés EN PREMIER, avant même l'objectif : ce sont les éléments dont
   * l'oubli coûte un patient.
   */
  redFlags?: RedFlag[];
  updatedAt: string;
  sections: FicheSection[];
  mnemonics: Mnemonic[];
  flashcards: Flashcard[];
  mindmap: Mindmap;
  sources: Source[];
};

export type DemarcheContent = FicheContent & {
  /** Clé de rattachement au QCM : `id` d'un `DiagnosticCase`. */
  diagnosticId: string;
};

export type DemarcheIndexEntry = {
  diagnosticId: string;
  slug: string;
  title: string;
  /** Nom de fichier sous `src/content/data/demarches/`. */
  file: string;
  status: "available" | "planned";
};
