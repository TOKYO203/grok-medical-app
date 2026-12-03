// Types du module « Examen clinique » — méthode et parcours guidés par système.
//
// V2 : le module ne se limite plus à la neurologie. Il porte d'abord la MÉTHODE
// (FONDATIONS), puis les systèmes (NEURO, CARDIO, RESPI, ABDO). Chaque leçon
// peut exposer une checklist de gestes (entraînement type ECOS), des erreurs
// fréquentes et ses sources.

export type System = "FONDATIONS" | "NEURO" | "CARDIO" | "RESPI" | "ABDO";

/** Nature éditoriale de la leçon (affichage et progression). */
export type LessonKind = "fondation" | "technique" | "ecos";

export interface SystemMeta {
  id: System;
  title: string;
  subtitle: string;
  description: string;
  objective: string;
  estimatedMin: number;
  /** Ordre d'affichage sur l'accueil du module. */
  order: number;
  /** Libellé court affiché sur la pastille (« Méthode », « Système »). */
  tag: string;
  /** Phrase d'accroche de la carte d'accueil. */
  promise: string;
}

export interface LessonMeta {
  id: string;
  system: System;
  order: number;
  title: string;
  durationMin: number;
  kind?: LessonKind;
  /** Leçon lisible sans licence (vitrine du module). */
  isFree?: boolean;
  /** Dernière leçon : examen final noté avec seuil de réussite. */
  isExam?: boolean;
  /** Seuil (%) de réussite de l'examen final. */
  passThreshold?: number;
}

export type ContentBlock =
  | { type: "text"; markdown: string }
  | { type: "callout"; tone: "info" | "warning" | "danger" | "success"; title?: string; markdown: string }
  | { type: "table"; headers: string[]; rows: string[][] }
  | { type: "list"; ordered?: boolean; items: string[] }
  | { type: "steps"; items: { n: string; title: string; text: string }[] }
  | { type: "image"; src: string; caption?: string; alt?: string };

export interface CheckQuizQuestion {
  question: string;
  choices: string[];
  correct: number;
  explanation: string;
}

/** Un geste de la checklist. `critical` = geste dont l'oubli invalide la station. */
export interface ChecklistItem {
  label: string;
  /** Précision de réalisation (où, comment, combien de temps). */
  detail?: string;
  critical?: boolean;
}

export interface LessonChecklist {
  title: string;
  /** Consigne d'usage (« à blanc, sans regarder la leçon »). */
  instruction?: string;
  /** Durée cible de la station en minutes. */
  durationMin?: number;
  items: ChecklistItem[];
}

/** Source bibliographique affichée en pied de leçon. */
export interface SourceRef {
  title: string;
  citation: string;
  url?: string;
}

export interface Lesson {
  id: string;
  system: System;
  order: number;
  title: string;
  durationMin: number;
  kind?: LessonKind;
  objectives: string[];
  content: ContentBlock[];
  /** Checklist d'entraînement (facultative). */
  checklist?: LessonChecklist;
  /** Pièges classiques, affichés après le contenu. */
  commonErrors?: string[];
  keyPoints: string[];
  checkQuiz: CheckQuizQuestion[];
  /** Sources de la leçon (livre, OMS, société savante). */
  sources?: SourceRef[];
  disclaimer?: string;
  isExam?: boolean;
  passThreshold?: number;
}
