// Catalogue du module « Examen clinique » — méthode + parcours par système.
//
// Modèle ECG : les métadonnées de navigation vivent ici, en TypeScript, sans
// payload pédagogique. Les leçons sont des JSON servis à la demande :
//   • leçons gratuites : actifs PUBLICs (public/content/examen-clinique/*.json),
//     vitrine du module, lisibles sans licence ;
//   • autres leçons : private/content/examen-clinique/, servies sous jeton de
//     contenu par le garde commun /content/$type/$file (famille
//     "examen-clinique").
//
// ⚠️ Aucun JSON de leçon n'est importé statiquement : rien du contenu premium
// ne doit entrer dans le bundle client (scripts/bundle-content.test.mjs).

import { fetchWithAuth } from "@/lib/auth/session";
import type { ContentBlock, Lesson, LessonKind, LessonMeta, SourceRef, System, SystemMeta } from "./types";

export const EXAMEN_CLINIQUE_ASSET_BASE = "/content/examen-clinique";

/** Ordre d'affichage des parcours sur l'accueil du module. */
export const SYSTEMS: SystemMeta[] = [
  {
    id: "FONDATIONS",
    title: "La méthode",
    subtitle: "Bien commencer, bien conclure",
    description:
      "Ce qui se joue avant le premier geste : l'entretien, l'installation, les constantes, l'examen général et la présentation. La méthode qui rend les autres examens propres.",
    objective:
      "Mener un entretien structuré, installer le patient dans le respect et la sécurité, mesurer les constantes de façon fiable, puis rédiger et présenter une observation claire.",
    estimatedMin: 56,
    order: 1,
    tag: "Méthode",
    promise: "Le socle gratuit : entretien, installation, constantes, observation, présentation.",
  },
  {
    id: "NEURO",
    title: "Neurologie",
    subtitle: "Du GCS aux réflexes",
    description:
      "Le système d'examen le plus redouté des étudiants, déroulé en 10 leçons guidées : un ordre, des gestes précis, un vocabulaire reproductible.",
    objective:
      "Dérouler un examen neurologique complet, orienté et reproductible — et décrire ce qu'on voit avec le bon vocabulaire.",
    estimatedMin: 108,
    order: 2,
    tag: "Système",
    promise: "Une séquence unique, des asymétries comparées, un vocabulaire qui ne se discute pas.",
  },
  {
    id: "CARDIO",
    title: "Cardiovasculaire",
    subtitle: "Du pouls au souffle",
    description:
      "Pouls, pression artérielle, pression veineuse jugulaire, choc de pointe, bruits et souffles : l'examen cardiovasculaire dans l'ordre où il se fait au lit du patient.",
    objective:
      "Conduire un examen cardiovasculaire complet, mesurer les constantes utiles, décrire un souffle par sa chronologie, son foyer et son irradiation, puis conclure proprement.",
    estimatedMin: 63,
    order: 3,
    tag: "Système",
    promise: "Un souffle ne se devine pas : il se décrit. Chronologie, foyer, irradiation, manœuvres.",
  },
  {
    id: "RESPI",
    title: "Respiratoire",
    subtitle: "Inspecter, percuter, écouter",
    description:
      "Le thorax se compare sans arrêt : inspection, signes périphériques, palpation, percussion et auscultation, jusqu'aux syndromes pleuraux et parenchymateux.",
    objective:
      "Mener un examen respiratoire comparatif, reconnaître les grands syndromes thoraciques et présenter les signes qui les distinguent.",
    estimatedMin: 53,
    order: 4,
    tag: "Système",
    promise: "Droite contre gauche, à chaque étape : la comparaison est la règle de lecture.",
  },
  {
    id: "ABDO",
    title: "Abdominal",
    subtitle: "Observer avant de palper",
    description:
      "Un abdomen s'examine dans un ordre qui protège l'information : inspection, auscultation, percussion, puis palpation. Foie, rate, reins, ascite et signes péritonéaux.",
    objective:
      "Conduire un examen abdominal méthodique, palper les organes avec la bonne technique et reconnaître les signes qui imposent un avis urgent.",
    estimatedMin: 53,
    order: 5,
    tag: "Système",
    promise: "Auscultation avant palpation, main chaude, zone douloureuse en dernier.",
  },
];

/** Toutes les leçons, dans l'ordre de lecture global. */
export const LESSONS: LessonMeta[] = [
  // ── Méthode (gratuite) ───────────────────────────────────────────────────
  { id: "fond-01", system: "FONDATIONS", order: 1, title: "L'entretien qui fait le diagnostic", durationMin: 12, kind: "fondation", isFree: true },
  { id: "fond-02", system: "FONDATIONS", order: 2, title: "Installer l'examen : consentement, hygiène, pudeur", durationMin: 10, kind: "fondation", isFree: true },
  { id: "fond-03", system: "FONDATIONS", order: 3, title: "Les constantes vitales bien mesurées", durationMin: 12, kind: "fondation", isFree: true },
  { id: "fond-04", system: "FONDATIONS", order: 4, title: "L'examen général en 60 secondes", durationMin: 10, kind: "fondation", isFree: true },
  { id: "fond-05", system: "FONDATIONS", order: 5, title: "Rédiger et présenter : le beau travail", durationMin: 12, kind: "fondation", isFree: true },

  // ── Neurologie ───────────────────────────────────────────────────────────
  { id: "neuro-01", system: "NEURO", order: 1, title: "Les 9 temps de l'examen neurologique", durationMin: 8, kind: "technique", isFree: true },
  { id: "neuro-02", system: "NEURO", order: 2, title: "Conscience : le GCS en pratique", durationMin: 10, kind: "technique" },
  { id: "neuro-03", system: "NEURO", order: 3, title: "Langage : dépister une aphasie en 3 minutes", durationMin: 10, kind: "technique" },
  { id: "neuro-04", system: "NEURO", order: 4, title: "Les paires crâniennes, de I à XII", durationMin: 12, kind: "technique" },
  { id: "neuro-05", system: "NEURO", order: 5, title: "Motricité : tonus et force (MRC 0 à 5)", durationMin: 10, kind: "technique" },
  { id: "neuro-06", system: "NEURO", order: 6, title: "Réflexes : ROT, Babinski et cutanés", durationMin: 10, kind: "technique" },
  { id: "neuro-07", system: "NEURO", order: 7, title: "Sensibilité : modes et topographie", durationMin: 10, kind: "technique" },
  { id: "neuro-08", system: "NEURO", order: 8, title: "Coordination : cérébellum et Romberg", durationMin: 8, kind: "technique" },
  { id: "neuro-09", system: "NEURO", order: 9, title: "Syndrome méningé et examen du comateux", durationMin: 10, kind: "technique" },
  { id: "neuro-10", system: "NEURO", order: 10, title: "Examen final — Neurologie", durationMin: 20, kind: "ecos", isExam: true, passThreshold: 80 },

  // ── Cardiovasculaire ─────────────────────────────────────────────────────
  { id: "cardio-01", system: "CARDIO", order: 1, title: "L'interrogatoire cardiovasculaire", durationMin: 12, kind: "technique", isFree: true },
  { id: "cardio-02", system: "CARDIO", order: 2, title: "Inspection, pouls, pression artérielle et PVJ", durationMin: 13, kind: "technique" },
  { id: "cardio-03", system: "CARDIO", order: 3, title: "Auscultation : les bruits du cœur", durationMin: 12, kind: "technique" },
  { id: "cardio-04", system: "CARDIO", order: 4, title: "Les souffles : décrire avant de nommer", durationMin: 14, kind: "technique" },
  { id: "cardio-05", system: "CARDIO", order: 5, title: "Station ECOS — examen cardiovasculaire", durationMin: 12, kind: "ecos" },

  // ── Respiratoire ─────────────────────────────────────────────────────────
  { id: "respi-01", system: "RESPI", order: 1, title: "L'interrogatoire respiratoire", durationMin: 12, kind: "technique", isFree: true },
  { id: "respi-02", system: "RESPI", order: 2, title: "Inspection et signes périphériques", durationMin: 12, kind: "technique" },
  { id: "respi-03", system: "RESPI", order: 3, title: "Palpation, percussion, auscultation", durationMin: 15, kind: "technique" },
  { id: "respi-04", system: "RESPI", order: 4, title: "Station ECOS — examen respiratoire", durationMin: 14, kind: "ecos" },

  // ── Abdominal ────────────────────────────────────────────────────────────
  { id: "abdo-01", system: "ABDO", order: 1, title: "L'interrogatoire abdominal", durationMin: 12, kind: "technique", isFree: true },
  { id: "abdo-02", system: "ABDO", order: 2, title: "Inspection, auscultation, percussion", durationMin: 12, kind: "technique" },
  { id: "abdo-03", system: "ABDO", order: 3, title: "Palpation : foie, rate, reins, douleur", durationMin: 14, kind: "technique" },
  { id: "abdo-04", system: "ABDO", order: 4, title: "Station ECOS — examen abdominal", durationMin: 15, kind: "ecos" },
];

export function getSystem(id: string): SystemMeta | undefined {
  return SYSTEMS.find((system) => system.id === id);
}

export function systemLessons(system: System): LessonMeta[] {
  return LESSONS.filter((lesson) => lesson.system === system).sort((a, b) => a.order - b.order);
}

/** Id de la leçon d'ordre N-1 dans le même système (règle de déblocage). */
export function previousLessonId(system: System, order: number): string | undefined {
  const previous = systemLessons(system).find((lesson) => lesson.order === order - 1);
  return previous === undefined ? undefined : previous.id;
}

export function previousSystemLesson(lesson: LessonMeta): LessonMeta | undefined {
  return systemLessons(lesson.system).find((candidate) => candidate.order === lesson.order - 1);
}

export function nextSystemLesson(lesson: LessonMeta): LessonMeta | undefined {
  return systemLessons(lesson.system).find((candidate) => candidate.order === lesson.order + 1);
}

export type LessonLoad =
  | { status: "ok"; data: Lesson }
  | { status: "locked" }
  | { status: "missing" };

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

const SYSTEM_IDS: ReadonlySet<string> = new Set<System>(["FONDATIONS", "NEURO", "CARDIO", "RESPI", "ABDO"]);
const KIND_IDS: ReadonlySet<string> = new Set<LessonKind>(["fondation", "technique", "ecos"]);

function isContentBlock(value: unknown): value is ContentBlock {
  if (value === null || typeof value !== "object") return false;
  const block = value as { type?: unknown };
  return (
    block.type === "text" ||
    block.type === "callout" ||
    block.type === "table" ||
    block.type === "list" ||
    block.type === "steps" ||
    block.type === "image"
  );
}

function isCheckQuizQuestion(value: unknown): value is Lesson["checkQuiz"][number] {
  if (value === null || typeof value !== "object") return false;
  const q = value as { question?: unknown; choices?: unknown; correct?: unknown; explanation?: unknown };
  return (
    isNonEmptyString(q.question) &&
    Array.isArray(q.choices) &&
    q.choices.every(isNonEmptyString) &&
    typeof q.correct === "number" &&
    q.correct >= 0 &&
    Array.isArray(q.choices) &&
    q.correct < q.choices.length &&
    typeof q.explanation === "string"
  );
}

function isChecklist(value: unknown): boolean {
  if (value === null || typeof value !== "object") return false;
  const checklist = value as { title?: unknown; items?: unknown };
  if (!isNonEmptyString(checklist.title) || !Array.isArray(checklist.items) || checklist.items.length === 0) {
    return false;
  }
  return checklist.items.every((item) => {
    if (item === null || typeof item !== "object") return false;
    const step = item as { label?: unknown; detail?: unknown; critical?: unknown };
    return (
      isNonEmptyString(step.label) &&
      (step.detail === undefined || typeof step.detail === "string") &&
      (step.critical === undefined || typeof step.critical === "boolean")
    );
  });
}

function isSource(value: unknown): value is SourceRef {
  if (value === null || typeof value !== "object") return false;
  const source = value as { title?: unknown; citation?: unknown; url?: unknown };
  return (
    isNonEmptyString(source.title) &&
    isNonEmptyString(source.citation) &&
    (source.url === undefined || typeof source.url === "string")
  );
}

function isLesson(value: unknown): value is Lesson {
  if (value === null || typeof value !== "object") return false;
  const lesson = value as Partial<Lesson>;
  return (
    isNonEmptyString(lesson.id) &&
    isNonEmptyString(lesson.title) &&
    typeof lesson.system === "string" &&
    SYSTEM_IDS.has(lesson.system) &&
    (lesson.kind === undefined || (typeof lesson.kind === "string" && KIND_IDS.has(lesson.kind))) &&
    Array.isArray(lesson.objectives) &&
    lesson.objectives.every(isNonEmptyString) &&
    Array.isArray(lesson.content) &&
    lesson.content.every(isContentBlock) &&
    Array.isArray(lesson.keyPoints) &&
    Array.isArray(lesson.checkQuiz) &&
    lesson.checkQuiz.every(isCheckQuizQuestion) &&
    (lesson.checklist === undefined || isChecklist(lesson.checklist)) &&
    (lesson.commonErrors === undefined ||
      (Array.isArray(lesson.commonErrors) && lesson.commonErrors.every(isNonEmptyString))) &&
    (lesson.sources === undefined || (Array.isArray(lesson.sources) && lesson.sources.every(isSource))) &&
    (lesson.disclaimer === undefined || typeof lesson.disclaimer === "string")
  );
}

/** 401/403 (pas de licence ou jeton expiré) et 503 (garde non configuré). */
function isClosedStatus(status: number): boolean {
  return status === 401 || status === 403 || status === 503;
}

const lessonCache = new Map<string, LessonLoad>();

function cache(id: string, value: LessonLoad): LessonLoad {
  lessonCache.set(id, value);
  return value;
}

/**
 * Charge une leçon : les leçons gratuites en actif public (simple fetch), les
 * autres sous jeton (fetchWithAuth). Ne lève jamais : la page affiche l'état.
 */
export async function loadLesson(id: string): Promise<LessonLoad> {
  const cached = lessonCache.get(id);
  if (cached) return cached;

  const meta = LESSONS.find((lesson) => lesson.id === id);
  if (!meta) return { status: "missing" };

  const url = EXAMEN_CLINIQUE_ASSET_BASE + "/" + id + ".json";

  try {
    const response = meta.isFree
      ? await fetch(url, { headers: { accept: "application/json" } })
      : await fetchWithAuth(url, { headers: { accept: "application/json" } });

    // On ne mémorise QUE les leçons réellement chargées : un verrou (licence
    // activée plus tard) ou une absence (contenu publié plus tard) doit pouvoir
    // être retenté sans rechargement de page.
    if (isClosedStatus(response.status)) return { status: "locked" };
    if (!response.ok) return { status: "missing" };

    const raw = (await response.json()) as unknown;
    if (!isLesson(raw)) return { status: "missing" };
    return cache(id, { status: "ok", data: raw });
  } catch {
    return { status: "missing" };
  }
}
