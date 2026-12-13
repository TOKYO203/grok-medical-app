// Phase 4 — UX « navigation classée » : configuration unique de la navigation.
// Le shell desktop, le tiroir mobile et la palette de commandes consomment tous
// cette même taxonomie : chaque surface de l'app y est rangée dans un groupe
// avec sa clé i18n — une seule source, systématique et cohérente.
import {
  Activity,
  AudioWaveform,
  Brain,
  BadgePercent,
  BookMarked,
  Calculator,
  ClipboardCheck,
  Compass,
  Home,
  Microscope,
  Layers3,
  Library,
  RotateCcw,
  FlaskConical,
  PersonStanding,
  ScanLine,
  Stethoscope,
  Trophy,
  Upload,
  UserRound,
  type LucideIcon,
} from "lucide-react";

export type NavEntry = {
  /** Cible de la route (déclarée sous src/routes/). */
  to: string;
  /** Clé i18n du libellé complet. */
  labelKey: string;
  /** Clé i18n du libellé court (barre mobile). */
  shortKey?: string;
  icon: LucideIcon;
};

/** Identifiant stable d'un groupe secondaire (onglets, accordéon, mémoire). */
export type NavGroupId = "learn" | "train" | "tools" | "community";

export type NavGroup = {
  /** Identifiant stable : clé d'onglet, d'accordéon et de session. */
  id: NavGroupId;
  /** Clé i18n du titre du groupe (kicker de section). */
  labelKey: string;
  items: readonly NavEntry[];
};

/** Onglets principaux : barre mobile en bas + premier bloc de la sidebar. */
export const NAV = [
  { to: "/", labelKey: "nav.home", shortKey: "nav.homeShort", icon: Home },
  { to: "/demarche", labelKey: "nav.orientation", shortKey: "nav.orientationShort", icon: Compass },
  { to: "/cas", labelKey: "nav.cases", shortKey: "nav.casesShort", icon: Stethoscope },
  { to: "/nosographie", labelKey: "nav.nosography", shortKey: "nav.nosographyShort", icon: BookMarked },
  { to: "/profil", labelKey: "nav.profile", shortKey: "nav.profileShort", icon: UserRound },
] as const satisfies readonly NavEntry[];

/*
 * Surfaces secondaires, classées en groupes (Phase 4 : « tout est rangé »).
 * Chaque entrée expose une page réelle : plus aucun recoin de l'app n'est
 * accessible uniquement par un lien au fil d'une page ou par la palette.
 */
export const EXPLORE_GROUPS = [
  {
    id: "learn",
    labelKey: "nav.group.learn",
    items: [
      { to: "/bibliotheque", labelKey: "nav.library", icon: Library },
      { to: "/parcours", labelKey: "nav.parcours", icon: Layers3 },
      { to: "/revue", labelKey: "nav.review", icon: RotateCcw },
    ],
  },
  {
    id: "train",
    labelKey: "nav.group.train",
    items: [
      // « Signes & Syndromes » ouvre le groupe : c'est le raisonnement inversé
      // (cas → déduction → triade), le plus formateur des entraînements — il ne
      // doit plus être le dernier item du tiroir.
      { to: "/signes", labelKey: "nav.signes", icon: Brain },
      { to: "/ecg", labelKey: "nav.ecgCases", icon: Activity },
      { to: "/examen-clinique", labelKey: "nav.clinicalExam", icon: PersonStanding },
      { to: "/imagerie", labelKey: "nav.imagerie", icon: ScanLine },
      { to: "/histologie", labelKey: "nav.histologie", icon: Microscope },
      { to: "/auscultation", labelKey: "nav.auscultation", icon: AudioWaveform },
      { to: "/examen", labelKey: "nav.mockExam", icon: ClipboardCheck },
    ],
  },
  {
    id: "tools",
    labelKey: "nav.group.tools",
    items: [
      { to: "/calculateurs", labelKey: "nav.calculators", icon: Calculator },
      { to: "/valeurs-reference", labelKey: "nav.valeursReference", icon: FlaskConical },
      { to: "/import", labelKey: "nav.importDeck", icon: Upload },
    ],
  },
  {
    id: "community",
    labelKey: "nav.group.community",
    items: [
      { to: "/classement", labelKey: "nav.leaderboard", icon: Trophy },
      { to: "/tarifs", labelKey: "nav.pricing", icon: BadgePercent },
    ],
  },
] as const satisfies readonly NavGroup[];

/** État actif partagé : exact pour la racine, préfixé pour les pages enfants. */
export function isActive(pathname: string, to: string) {
  if (to === "/") return pathname === "/";
  return pathname === to || pathname.startsWith(`${to}/`);
}

/**
 * Groupe secondaire ouvert par défaut : « Apprendre ». C'est l'entrée la plus
 * fréquente (bibliothèque, parcours, révision) — le tiroir mobile et
 * l'accordéon desktop s'ouvrent donc sur lui, jamais sur une liste à plat.
 */
export const DEFAULT_EXPLORE_GROUP: NavGroupId = "learn";

/** Groupe qui contient la page courante, s'il y en a un. */
export function exploreGroupForPath(pathname: string): NavGroupId | undefined {
  return EXPLORE_GROUPS.find((group) =>
    group.items.some((item) => isActive(pathname, item.to)),
  )?.id;
}

export function exploreGroup(id: NavGroupId): NavGroup | undefined {
  return EXPLORE_GROUPS.find((group) => group.id === id);
}

/**
 * Mémoire de session (onglet/accordéon ouverts) — `sessionStorage` plutôt qu'un
 * état local : le tiroir mobile est démonté à chaque fermeture et le shell se
 * rend des deux côtés (SSR puis client), donc un état de module ne survivrait
 * ni au rechargement ni à la navigation. Lecture/écriture best-effort : en
 * navigation privée la clé peut être refusée, on retombe alors sur le défaut.
 */
const EXPLORE_GROUP_STORAGE_KEY = "optimus.nav.exploreGroup";

export function readExploreGroup(): NavGroupId | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.sessionStorage.getItem(EXPLORE_GROUP_STORAGE_KEY);
    return EXPLORE_GROUPS.some((group) => group.id === value) ? (value as NavGroupId) : null;
  } catch {
    return null;
  }
}

export function rememberExploreGroup(id: NavGroupId) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(EXPLORE_GROUP_STORAGE_KEY, id);
  } catch {
    /* stockage indisponible : la navigation reste fonctionnelle */
  }
}
