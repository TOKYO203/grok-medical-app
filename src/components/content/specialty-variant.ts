/**
 * Variantes d'illustration de spécialité — **mapping pur**, sans React.
 *
 * Pourquoi ce module existe : la page `/nosographie` affichait 21 photos JPG
 * (plus deux images Wikimedia) pour les spécialités du référentiel. Ces photos
 * étaient hétérogènes (cadrages, lumières, licences) et cassaient l'unité
 * éditoriale de la planche. On les remplace par 21 planches SVG **dessinées**
 * (voir `specialty-cover.tsx`), stabilisées par le même gabarit 400 × 240.
 *
 * Ce fichier isole la **règle de résolution** (libellé de spécialité → variante)
 * du rendu SVG : la règle est testable sans DOM, et la couverture du catalogue
 * (aucune spécialité ne doit tomber dans le repli générique) est verrouillée par
 * `specialty-variant.test.ts`.
 *
 * Le repli `generique` n'est pas une erreur : c'est le rendu sûr pour une
 * spécialité inconnue (import de deck, libellé libre, futur référentiel).
 */

/** Les 21 planches dédiées, dans l'ordre éditorial de la planche. */
export const SPECIALTY_VARIANTS = [
  "cardio",
  "hemato",
  "infectio",
  "pneumo",
  "nephro",
  "endocrino",
  "metabolisme",
  "dermato",
  "pediatrie",
  "gyn-obs",
  "psychiatrie",
  "orl",
  "rhumato",
  "ortho",
  "gastro",
  "urgences",
  "reanimation",
  "ophtalmo",
  "stomato",
  "chirurgie",
  "neuro",
] as const;

export type SpecialtyVariant = (typeof SPECIALTY_VARIANTS)[number] | "generique";

/** Libellé français de chaque variante (titres d'accessibilité, documentation). */
export const SPECIALTY_VARIANT_LABELS: Record<SpecialtyVariant, string> = {
  cardio: "Cœur et tracé électrocardiographique",
  hemato: "Hématies et goutte de sang",
  infectio: "Virion et bacille",
  pneumo: "Arbre bronchique",
  nephro: "Rein et néphron",
  endocrino: "Thyroïde et axe hypothalamo-hypophysaire",
  metabolisme: "Hexose et réaction",
  dermato: "Couches cutanées",
  pediatrie: "Nourrisson et courbe de croissance",
  "gyn-obs": "Utérus et grossesse",
  psychiatrie: "Profil et ondes cérébrales",
  orl: "Oreille",
  rhumato: "Articulation",
  ortho: "Os long et cal",
  gastro: "Estomac et côlon",
  urgences: "Croix et tracé de monitorage",
  reanimation: "Moniteur et courbe",
  ophtalmo: "Œil et rétine",
  stomato: "Dent",
  chirurgie: "Bistouri et suture",
  neuro: "Encéphale et axone",
  generique: "Stéthoscope (spécialité non répertoriée)",
};

/** Normalisation : minuscules, sans accents, espaces et tirets homogènes. */
function normalizeSpecialty(specialty: string | null | undefined): string {
  if (!specialty) return "";
  return specialty
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Résout la variante d'illustration d'un libellé de spécialité.
 *
 * L'ordre des tests est **significatif** :
 *  - `neuro` avant `chirurg` → « Neurochirurgie » montre l'encéphale, pas le
 *    bistouri ;
 *  - `chirurg` avant `pediat` → « Chirurgie pédiatrique » reste une chirurgie ;
 *  - `orthop` avant `pediat` → « Orthopédie pédiatrique » reste un os.
 *
 * `urologie` rejoint `nephro` (rein + néphron) : l'appareil urinaire n'a pas de
 * planche dédiée dans les 21 variantes, mais son anatomie est celle du rein.
 * `Médecine physique` rejoint `rhumato` (articulation, rééducation).
 */
export function resolveSpecialtyVariant(
  specialty: string | null | undefined,
): SpecialtyVariant {
  const key = normalizeSpecialty(specialty);
  if (!key) return "generique";

  if (key.includes("psychiat")) return "psychiatrie";
  if (key.includes("neuro")) return "neuro";
  if (key.includes("cardio")) return "cardio";
  if (key.includes("hemat")) return "hemato";
  if (key.includes("infectio")) return "infectio";
  if (key.includes("pneumo")) return "pneumo";
  if (key.includes("nephro") || key.includes("urolog")) return "nephro";
  if (key.includes("endocrino")) return "endocrino";
  if (key.includes("metabol")) return "metabolisme";
  if (key.includes("dermato")) return "dermato";
  if (key.includes("gyn") || key.includes("obst")) return "gyn-obs";
  if (key.includes("orl")) return "orl";
  if (key.includes("rhumato") || key.includes("physique")) return "rhumato";
  if (key.includes("orthop")) return "ortho";
  if (key.includes("gastro")) return "gastro";
  if (key.includes("urgence")) return "urgences";
  if (key.includes("reanimation")) return "reanimation";
  if (key.includes("ophtalmo")) return "ophtalmo";
  if (key.includes("stomato")) return "stomato";
  if (key.includes("chirurg")) return "chirurgie";
  if (key.includes("pediat")) return "pediatrie";

  return "generique";
}
