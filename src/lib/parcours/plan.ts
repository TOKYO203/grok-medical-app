import { deckProgressPct } from "../../core/mastery.ts";
import { LEVEL_LABEL, LEVEL_ORDER } from "../../core/curriculum.ts";
import type { CurriculumSpecialty, Level } from "../../core/curriculum.ts";
import type { Deck, DeckProgress, Profile } from "../../core/types.ts";
import { deriveStepLabel, extractDeckLevel } from "../library/deck-series.ts";

/**
 * Plan de parcours — logique pure de la route /parcours.
 *
 * Un « parcours » est une **suite ordonnée d'étapes** déjà présente dans le
 * curriculum :
 *  - une branche à plusieurs decks (ex. `cardio:sca` : L2 → L3 → L4 → L5 → INT) ;
 *  - ou, pour les spécialités faites de branches à un seul deck (ex.
 *    Fondamentaux & Sémiologie), un parcours d'entrée qui réunit ces modules.
 *
 * Le module ne crée aucune donnée : il lit `deckProgressPct`, les niveaux du
 * curriculum et les droits d'accès fournis par l'appelant. Il ne coche donc
 * jamais une étape sans progression réelle.
 */

export type ParcoursStepState = "done" | "current" | "upcoming" | "locked" | "unavailable";

export type ParcoursStep = {
  deckId: string;
  /** Titre réel du Deck, ou libellé de repli si le Deck manque au catalogue. */
  title: string;
  subtitle: string;
  /** Nom court de l'étape : « Sémiologie », « Diagnostic »… */
  label: string;
  level: Level | null;
  studyYear: number | null;
  /** Nombre de questions annoncé par le catalogue (aperçu Premium inclus). */
  questionCount: number;
  /** Durée estimée, même règle que les cartes de contenu. */
  minutes: number;
  /** Progression réelle du Deck (0–100). */
  progress: number;
  accessible: boolean;
  /** Le Deck existe-t-il réellement dans le catalogue ? */
  available: boolean;
  state: ParcoursStepState;
  current: boolean;
};

export type ParcoursCtaKind = "start" | "resume" | "preview" | "complete" | "explore";

export type ParcoursPlan = {
  /** Identifiant stable : `<specialtyId>:<branchId>` ou `<specialtyId>:decouverte`. */
  id: string;
  specialtyId: string;
  specialtyLabel: string;
  specialtyIcon: string;
  /** Libellé du parcours. */
  label: string;
  icon: string;
  description: string;
  steps: ParcoursStep[];
  currentIndex: number;
  currentStep: ParcoursStep | null;
  /** Alias explicite de `currentStep` pour les appelants. */
  nextStep: ParcoursStep | null;
  doneCount: number;
  accessibleCount: number;
  hasProgress: boolean;
  isComplete: boolean;
  progressPct: number;
  positionLabel: string;
  ctaKind: ParcoursCtaKind;
  /** Pourquoi ce parcours est proposé (2–3 raisons lisibles). */
  reasons: string[];
};

export type BuildParcoursInput = {
  curricula: CurriculumSpecialty[];
  decks: Deck[];
  progress: Record<string, DeckProgress>;
  profile: Pick<Profile, "studyYear" | "prioritySubjects">;
  /** Niveau de l'étudiant, converti par l'appelant. */
  userLevel: Level;
  /** Règle d'accès réelle (`hasAccess` du store). */
  isAccessible: (deck: Deck) => boolean;
};

type PlanBase = Omit<
  ParcoursPlan,
  | "steps"
  | "currentIndex"
  | "currentStep"
  | "nextStep"
  | "doneCount"
  | "accessibleCount"
  | "hasProgress"
  | "isComplete"
  | "progressPct"
  | "positionLabel"
  | "ctaKind"
  | "reasons"
> & { steps: StepSeed[] };

type StepSeed = Omit<ParcoursStep, "state" | "current">;

/** Progression pct d'un Deck — même règle que le reste du produit. */
function progressOf(deck: Deck, progress: Record<string, DeckProgress>): number {
  return deckProgressPct(deck, progress[deck.id]);
}

function levelFromYear(year: number): Level | null {
  if (!Number.isFinite(year) || year <= 0) return null;
  if (year >= 6) return "INTERNE";
  return (`L${Math.max(1, Math.min(5, Math.round(year)))}` as Level);
}

function fallbackLevel(branch: { levels: Level[] }): Level | null {
  return branch.levels[branch.levels.length - 1] ?? null;
}

function levelIndex(level: Level | null): number {
  return level ? LEVEL_ORDER.indexOf(level) : 99;
}

function branchLevelIndex(branch: { levels: Level[] }): number {
  if (branch.levels.length === 0) return 99;
  return Math.min(...branch.levels.map((level) => levelIndex(level)));
}

function buildBranchSteps(
  branch: CurriculumSpecialty["branches"][number],
  series: boolean,
  deckMap: ReadonlyMap<string, Deck>,
  progress: Record<string, DeckProgress>,
  isAccessible: (deck: Deck) => boolean,
): StepSeed[] {
  return branch.decks.map((deckId) => {
    const deck = deckMap.get(deckId);
    if (!deck) {
      return {
        deckId,
        title: "Module bientôt disponible",
        subtitle: "Cette étape n'est pas encore ouverte.",
        label: branch.label,
        level: extractDeckLevel(deckId) ?? fallbackLevel(branch),
        studyYear: null,
        questionCount: 0,
        minutes: 0,
        progress: 0,
        accessible: false,
        available: false,
      };
    }

    const level =
      extractDeckLevel(deckId) ?? fallbackLevel(branch) ?? levelFromYear(deck.studyYear);
    const questionCount = deck.questionCount ?? deck.questions.length;
    return {
      deckId,
      title: deck.title,
      subtitle: deck.subtitle || deck.subject,
      // Dans un escalier, le nom de la marche est plus utile que le niveau seul.
      // Une branche à un deck n'a pas d'escalier : son libellé est le sujet.
      label: series ? (deriveStepLabel(deckId, deck.title) ?? branch.label) : branch.label,
      level,
      studyYear: deck.studyYear || null,
      questionCount,
      minutes: Math.max(3, Math.round(questionCount * 0.7)),
      progress: progressOf(deck, progress),
      accessible: isAccessible(deck),
      available: true,
    };
  });
}

function finalizePlan(base: PlanBase, progress: Record<string, DeckProgress>): ParcoursPlan {
  const steps: ParcoursStep[] = base.steps.map((seed) => ({
    ...seed,
    state: !seed.available ? "unavailable" : seed.progress >= 100 ? "done" : "upcoming",
    current: false,
  }));

  /*
   * Étape courante = première étape ni terminée ni indisponible. On s'arrête
   * sur une étape verrouillée (elle est bien la prochaine, mais son action est
   * un aperçu) au lieu de sauter par-dessus : sauter donnerait l'illusion
   * d'une progression alors que le contenu n'est pas accessible.
   */
  const currentIndex = steps.findIndex(
    (step) => step.state !== "done" && step.state !== "unavailable",
  );

  if (currentIndex >= 0) {
    const current = steps[currentIndex];
    if (current) {
      current.current = true;
      current.state = current.accessible ? "current" : "locked";
    }
    for (let index = currentIndex + 1; index < steps.length; index += 1) {
      const step = steps[index];
      if (!step || step.state === "done" || step.state === "unavailable") continue;
      step.state = step.accessible ? "upcoming" : "locked";
    }
  }

  const doneCount = steps.filter((step) => step.state === "done").length;
  const accessibleCount = steps.filter((step) => step.accessible).length;
  const isComplete = steps.length > 0 && steps.every((step) => step.state === "done");
  const hasProgress = steps.some(
    (step) =>
      step.progress > 0 || (progress[step.deckId]?.completedLessons?.length ?? 0) > 0,
  );
  const currentStep = currentIndex >= 0 ? (steps[currentIndex] ?? null) : null;
  const progressPct = steps.length > 0 ? Math.round((doneCount / steps.length) * 100) : 0;

  let ctaKind: ParcoursCtaKind;
  if (isComplete) ctaKind = "complete";
  else if (!currentStep) ctaKind = "explore";
  else if (!currentStep.accessible) ctaKind = "preview";
  else if (hasProgress) ctaKind = "resume";
  else ctaKind = "start";

  return {
    ...base,
    steps,
    currentIndex,
    currentStep,
    nextStep: currentStep,
    doneCount,
    accessibleCount,
    hasProgress,
    isComplete,
    progressPct,
    positionLabel: isComplete
      ? "Parcours terminé"
      : currentIndex >= 0
        ? `Étape ${currentIndex + 1} sur ${steps.length}`
        : "Parcours bientôt disponible",
    ctaKind,
    reasons: [],
  };
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function planMatchesSubject(plan: ParcoursPlan, subject: string): boolean {
  const needle = normalize(subject);
  if (!needle) return false;
  const haystack = normalize(
    [
      plan.specialtyLabel,
      plan.label,
      ...plan.steps.flatMap((step) => [step.title, step.label]),
    ].join(" "),
  );
  return haystack.includes(needle) || needle.includes(normalize(plan.specialtyLabel));
}

/**
 * Pertinence d'un parcours pour un profil.
 *
 * Ordre volontaire : un parcours **commencé et non terminé** passe devant, car
 * la promesse de l'écran est « reprendre où tu en es ». Viennent ensuite les
 * matières prioritaires, la proximité de niveau, l'année, puis l'accessibilité.
 */
function planRelevance(
  plan: ParcoursPlan,
  profile: BuildParcoursInput["profile"],
  userLevel: Level,
): number {
  let score = 0;
  if (plan.hasProgress && !plan.isComplete) score += 500;
  /*
   * Un parcours terminé reste le parcours affiché : c'est lui qui porte la
   * « fin claire » demandée par l'écran. Il passe juste après un parcours actif
   * (500) pour que reprendre un travail en cours reste prioritaire.
   */
  if (plan.isComplete) score += 450;

  if (profile.prioritySubjects.some((subject) => planMatchesSubject(plan, subject))) {
    score += 40;
  }

  const userIndex = levelIndex(userLevel);
  const nearest = Math.min(...plan.steps.map((step) => Math.abs(levelIndex(step.level) - userIndex)));
  if (nearest <= 1) score += 10;

  if (
    profile.studyYear > 0 &&
    plan.steps.some(
      (step) =>
        step.studyYear !== null && Math.abs(step.studyYear - profile.studyYear) <= 1,
    )
  ) {
    score += 5;
  }

  if (plan.accessibleCount > 0) score += 2;
  return score;
}

/** Pourquoi ce parcours : 2–3 raisons factuelles, jamais un score inventé. */
function recommendationReasons(
  plan: ParcoursPlan,
  profile: BuildParcoursInput["profile"],
  userLevel: Level,
): string[] {
  const reasons: string[] = [];
  const matchedPriority = profile.prioritySubjects.find((subject) =>
    planMatchesSubject(plan, subject),
  );
  if (matchedPriority) reasons.push(`matière prioritaire : ${matchedPriority}`);
  if (plan.hasProgress && !plan.isComplete) reasons.push("tu l'as déjà commencé");

  const userIndex = levelIndex(userLevel);
  const nearest = Math.min(...plan.steps.map((step) => Math.abs(levelIndex(step.level) - userIndex)));
  if (nearest <= 1) reasons.push(`adapté à ton niveau : ${LEVEL_LABEL[userLevel]}`);

  if (
    profile.studyYear > 0 &&
    plan.steps.some(
      (step) => step.studyYear !== null && Math.abs(step.studyYear - profile.studyYear) <= 1,
    )
  ) {
    reasons.push(`modules de ${profile.studyYear}e année`);
  }

  if (plan.accessibleCount > 0) {
    reasons.push(
      `${plan.accessibleCount} étape${plan.accessibleCount > 1 ? "s" : ""} accessible${
        plan.accessibleCount > 1 ? "s" : ""
      } sans Premium`,
    );
  }

  return reasons.slice(0, 3);
}

/**
 * Parcours de démarrage gratuit quand le parcours recommandé est entièrement
 * verrouillé : sans cela, un nouvel étudiant n'a aucune action réelle à faire.
 */
export function pickStarterPlan(
  plans: ParcoursPlan[],
  recommendedId: string | null,
): ParcoursPlan | null {
  const candidates = plans.filter(
    (plan) =>
      plan.id !== recommendedId &&
      plan.accessibleCount > 0 &&
      plan.nextStep?.accessible === true &&
      !plan.isComplete,
  );
  if (candidates.length === 0) return null;
  return (
    [...candidates].sort(
      (a, b) =>
        Number(b.hasProgress) - Number(a.hasProgress) ||
        b.doneCount - a.doneCount ||
        b.accessibleCount - a.accessibleCount,
    )[0] ?? null
  );
}

/** Parcours suivant quand le parcours affiché est terminé. */
export function pickSuccessorPlan(
  plans: ParcoursPlan[],
  currentId: string | null,
): ParcoursPlan | null {
  return (
    plans.find(
      (plan) =>
        plan.id !== currentId &&
        !plan.isComplete &&
        plan.nextStep?.accessible === true,
    ) ?? null
  );
}

/**
 * Construit tous les parcours disponibles, du plus pertinent au moins pertinent.
 * Le premier élément est le parcours recommandé.
 */
export function buildParcoursPlans(input: BuildParcoursInput): ParcoursPlan[] {
  const deckMap = new Map(input.decks.map((deck) => [deck.id, deck]));
  const plans: PlanBase[] = [];

  for (const specialty of input.curricula) {
    const seriesBranches = specialty.branches.filter(
      (branch) => !branch.skeleton && branch.decks.length >= 2,
    );

    for (const branch of seriesBranches) {
      plans.push({
        id: `${specialty.id}:${branch.id}`,
        specialtyId: specialty.id,
        specialtyLabel: specialty.label,
        specialtyIcon: specialty.icon,
        label: branch.label,
        icon: branch.icon,
        description: branch.description,
        steps: buildBranchSteps(
          branch,
          true,
          deckMap,
          input.progress,
          input.isAccessible,
        ),
      });
    }

    /*
     * Branches à un seul deck : elles ne forment pas d'escalier, mais
     * rassemblées par spécialité elles donnent un parcours d'entrée lisible
     * (Fondamentaux : Anatomie → Physiologie → Pharmacologie → Sémiologie).
     */
    const singleBranches = specialty.branches
      .filter((branch) => !branch.skeleton && branch.decks.length === 1)
      .sort((a, b) => branchLevelIndex(a) - branchLevelIndex(b));

    if (singleBranches.length > 0) {
      const steps = singleBranches.flatMap((branch) =>
        buildBranchSteps(branch, false, deckMap, input.progress, input.isAccessible),
      );
      const unique = singleBranches.length === 1 ? singleBranches[0] : undefined;
      plans.push({
        id: `${specialty.id}:decouverte`,
        specialtyId: specialty.id,
        specialtyLabel: specialty.label,
        specialtyIcon: specialty.icon,
        label: unique?.label ?? specialty.label,
        icon: unique?.icon ?? specialty.icon,
        description: unique?.description ?? specialty.description,
        steps,
      });
    }
  }

  const ranked = plans.map((base, order) => {
    const plan = finalizePlan(base, input.progress);
    const withReasons: ParcoursPlan = {
      ...plan,
      reasons: recommendationReasons(plan, input.profile, input.userLevel),
    };
    return {
      plan: withReasons,
      order,
      score: planRelevance(withReasons, input.profile, input.userLevel),
    };
  });

  ranked.sort((a, b) => b.score - a.score || a.order - b.order);
  return ranked.map((entry) => entry.plan);
}
