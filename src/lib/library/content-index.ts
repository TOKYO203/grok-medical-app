import type { CaseStep, ClinicalCase, Competency, Deck, DiagnosticCase, DiagnosticStep, Entitlement } from "@/core/types";
import { CLINICAL_CASES, DIAGNOSTIC_CASES } from "@/content/catalog";
import { specialtyCodeFromLabel } from "@/lib/library/specialty-label";
import { hasEntitlement } from "@/state/store";

export type ContentKind = "deck" | "case" | "diagnostic" | "tool";
export type ContentLevel = "intro" | "intermediate" | "advanced";

/** Lien typé vers une route de contenu. */
export type ContentLink =
  | { to: "/parcours/$deckId"; params: { deckId: string } }
  | { to: "/cas/$caseId"; params: { caseId: string } }
  | { to: "/demarche/$id"; params: { id: string } }
  | { to: "/calculateurs" }
  | { to: "/examen" }
  | { to: "/import" }
  | { to: "/parcours" };

export type ContentItem = {
  id: string;
  kind: ContentKind;
  title: string;
  subtitle: string;
  specialty: string;
  year: number | null;
  level: ContentLevel | null;
  competencies: Competency[];
  icon: string;
  emoji?: string;
  metric: string;
  minutes: number;
  link: ContentLink;
  locked: boolean;
};

export const KIND_META: Record<
  ContentKind,
  { label: string; short: string; emoji: string; tone: string }
> = {
  deck: { label: "Module", short: "Module", emoji: "📚", tone: "primary" },
  case: { label: "Cas clinique", short: "Cas", emoji: "🩺", tone: "accent" },
  diagnostic: { label: "Démarche", short: "Démarche", emoji: "🧭", tone: "info" },
  tool: { label: "Outil clinique", short: "Outil", emoji: "🧮", tone: "neutral" },
};

export const LEVEL_LABEL: Record<ContentLevel, string> = {
  intro: "Découverte",
  intermediate: "Consolidation",
  advanced: "Approfondissement",
};

/**
 * Code produit d'une spécialité (ex. « Urgences / Cardiologie » → `CARDIO`).
 *
 * Délégué à `specialtyCodeFromLabel` (src/lib/library/specialty-label.ts) pour
 * que le produit d'achat et la spécialité de REGROUPEMENT de la Bibliothèque
 * partagent un seul ordre de priorité — sinon une démarche transversale pouvait
 * être rangée sous « Urgences » tout en étant débloquée par le pack Cardiologie.
 */
export function specialtyCode(specialty: string): string {
  return specialtyCodeFromLabel(specialty);
}

/**
 * Produit « pack spécialité complète » (ex. `CARDIO_PACK_15`).
 *
 * Source unique de vérité alignée sur `orderProduct()` (src/content/purchase-order.ts)
 * qui émet `{CODE}_PACK_15` depuis la migration « 15 decks/spécialité » (commit 432e196).
 * Les anciens contrôles `_PACK_10` ne pouvaient jamais correspondre à une commande :
 * un acheteur d'un pack ne débloquait donc ni les cas cliniques ni les démarches.
 */
export function specialtyPackProduct(specialty: string): string {
  return `${specialtyCode(specialty)}_PACK_15`;
}

export function caseAccessible(clinical: ClinicalCase, entitlements: Entitlement[]): boolean {
  return (
    clinical.access === "free" ||
    hasEntitlement("OPTIMUS_PRO", entitlements) ||
    hasEntitlement(specialtyPackProduct(clinical.specialty), entitlements)
  );
}

function deckToItem(deck: Deck, entitlements: Entitlement[], tier: string): ContentItem {
  // Pentest §1 : la projection publique ne porte plus les questions Pro — le
  // compteur vient de `questionCount` (l'actif complet fusionne ensuite).
  const count = deck.questionCount ?? deck.questions.length;
  return {
    id: `deck:${deck.id}`,
    kind: "deck",
    title: deck.title,
    subtitle: deck.subtitle || deck.subject,
    specialty: deck.specialty,
    year: deck.studyYear || null,
    level: deck.difficulty,
    competencies: deck.competencies,
    icon: deck.icon,
    metric: `${count} question${count > 1 ? "s" : ""}`,
    minutes: Math.max(3, Math.round(count * 0.7)),
    link: { to: "/parcours/$deckId", params: { deckId: deck.id } },
    locked: !isDeckAccessible(deck, entitlements, tier),
  };
}

function isDeckAccessible(deck: Deck, entitlements: Entitlement[], tier: string): boolean {
  if (deck.access_policy.tier === "free") return true;
  if (tier === "pro") return true;
  return (
    hasEntitlement("OPTIMUS_PRO", entitlements) ||
    hasEntitlement(deck.access_policy.entitlement, entitlements)
  );
}

function caseToItem(clinical: ClinicalCase, entitlements: Entitlement[]): ContentItem {
  // Pentest §14 : la projection publique d'un cas Pro n'a pas de `steps`.
  const steps = ((clinical as { steps?: CaseStep[] }).steps ?? []).length;
  return {
    id: `case:${clinical.id}`,
    kind: "case",
    title: clinical.title,
    subtitle: clinical.summary,
    specialty: clinical.specialty,
    year: clinical.studyYear || null,
    level:
      clinical.difficulty === "advanced"
        ? "advanced"
        : clinical.difficulty === "intro"
          ? "intro"
          : "intermediate",
    competencies: ["clinical_reasoning", "diagnosis"],
    icon: "stethoscope",
    metric: steps > 0 ? `${steps} étape${steps > 1 ? "s" : ""}` : "Cas clinique",
    minutes: Math.max(4, steps * 2),
    link: { to: "/cas/$caseId", params: { caseId: clinical.id } },
    locked: !caseAccessible(clinical, entitlements),
  };
}

function diagnosticToItem(diagnostic: DiagnosticCase): ContentItem {
  // Pentest §15 : la projection publique d'une démarche n'a pas de `steps`.
  const steps = ((diagnostic as { steps?: DiagnosticStep[] }).steps ?? []).length;
  return {
    id: `diagnostic:${diagnostic.id}`,
    kind: "diagnostic",
    title: diagnostic.title,
    subtitle: diagnostic.vignette,
    specialty: diagnostic.specialty,
    year: null,
    level: "intermediate",
    competencies: ["diagnostic_orientation", "clinical_reasoning"],
    icon: "scan",
    metric: steps > 0 ? `${steps} étape${steps > 1 ? "s" : ""}` : "Démarche",
    minutes: Math.max(4, steps * 2),
    // Une démarche diagnostique s'ouvre sur sa propre page `/demarche/$id`.
    // (Historiquement branchée sur `/calculateurs` : la carte promettait une
    // démarche et livrait la page des scores cliniques.)
    link: { to: "/demarche/$id", params: { id: diagnostic.id } },
    locked: false,
  };
}

const TOOLS: ContentItem[] = [
  {
    id: "tool:calculateurs",
    kind: "tool",
    title: "Calculateurs cliniques",
    subtitle: "DFG, clairance, scores et règles de décision",
    specialty: "Outils",
    year: null,
    level: null,
    competencies: ["management"],
    icon: "activity",
    emoji: "🧮",
    metric: "Outils",
    minutes: 3,
    link: { to: "/calculateurs" },
    locked: false,
  },
  {
    id: "tool:examen",
    kind: "tool",
    title: "Examen blanc",
    subtitle: "Épreuve chronométrée tous decks confondus",
    specialty: "Outils",
    year: null,
    level: null,
    competencies: ["clinical_reasoning"],
    icon: "clipboard",
    emoji: "📝",
    metric: "Épreuve",
    minutes: 15,
    link: { to: "/examen" },
    locked: false,
  },
  {
    id: "tool:import",
    kind: "tool",
    title: "Importer un deck",
    subtitle: "Ajouter un deck premium signé ou lisible",
    specialty: "Outils",
    year: null,
    level: null,
    competencies: ["management"],
    icon: "globe",
    emoji: "📥",
    metric: "Gestion",
    minutes: 2,
    link: { to: "/import" },
    locked: false,
  },
];

export function buildContentIndex({
  decks,
  entitlements,
  tier,
  includeTools = true,
}: {
  decks: Deck[];
  entitlements: Entitlement[];
  tier: string;
  includeTools?: boolean;
}): ContentItem[] {
  const items: ContentItem[] = [
    ...decks.map((deck) => deckToItem(deck, entitlements, tier)),
    ...CLINICAL_CASES.map((clinical) => caseToItem(clinical, entitlements)),
    ...DIAGNOSTIC_CASES.map(diagnosticToItem),
    ...(includeTools ? TOOLS : []),
  ];
  return items;
}

export function uniqueSorted(values: (string | number | null)[]): string[] {
  return [...new Set(values.filter((v): v is string | number => v !== null && v !== ""))]
    .map((v) => String(v))
    .sort((a, b) => a.localeCompare(b, "fr"));
}
