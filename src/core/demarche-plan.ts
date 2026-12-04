/**
 * Plan éditorial canonique d'un chapitre d'ORIENTATION DIAGNOSTIQUE.
 *
 * Sept temps, toujours dans cet ordre :
 *   0. Introduction            — définir, situer l'intérêt, annoncer le plan
 *   1. Confirmer le symptôme   — interrogatoire, examen, faux positifs
 *   2. Évaluer la gravité      — urgence, terrain à risque, gestes immédiats
 *   3. Démarche étiologique    — causes fréquentes/graves/curables, examens
 *   4. Synthèse étiologique    — tableau par mécanisme, argument de chaque cause
 *   5. Conduite à tenir        — symptomatique, étiologique, surveillance, Madagascar
 *   6. Conclusion              — la démarche, la hantise, l'ouverture
 *
 * Le plan est une DONNÉE : il sert au sommaire, au rail de lecture et au calcul
 * de couverture. Aucun contenu médical n'est généré ici.
 */

export type DemarchePartId =
  | "introduction"
  | "symptome"
  | "gravite"
  | "etiologie"
  | "synthese"
  | "conduite"
  | "conclusion";

export type DemarchePart = {
  id: DemarchePartId;
  /** Numéro romain affiché ; chaîne vide pour l'introduction et la conclusion. */
  numeral: string;
  /** Libellé complet, tel qu'il apparaît dans le sommaire. */
  label: string;
  /** Libellé court pour les pastilles et le rail étroit. */
  short: string;
  /** Une phrase : ce que l'étudiant doit avoir fait à la fin de l'étape. */
  purpose: string;
};

export const DEMARCHE_PLAN: readonly DemarchePart[] = [
  {
    id: "introduction",
    numeral: "",
    label: "Introduction",
    short: "Introduction",
    purpose: "Définir le symptôme, montrer pourquoi il compte, annoncer la démarche.",
  },
  {
    id: "symptome",
    numeral: "I",
    label: "Confirmer le symptôme",
    short: "Confirmer",
    purpose: "Interrogatoire, examen physique et élimination des faux positifs.",
  },
  {
    id: "gravite",
    numeral: "II",
    label: "Évaluer la gravité",
    short: "Gravité",
    purpose: "Repérer l'urgence, le terrain à risque et les gestes immédiats.",
  },
  {
    id: "etiologie",
    numeral: "III",
    label: "Démarche étiologique",
    short: "Étiologies",
    purpose: "Chercher dans l'ordre : fréquent, grave, curable, puis rare.",
  },
  {
    id: "synthese",
    numeral: "IV",
    label: "Synthèse étiologique",
    short: "Synthèse",
    purpose: "Classer les causes par mécanisme, avec l'argument de chacune.",
  },
  {
    id: "conduite",
    numeral: "V",
    label: "Conduite à tenir",
    short: "Conduite",
    purpose: "Traiter, surveiller, orienter — y compris avec les moyens locaux.",
  },
  {
    id: "conclusion",
    numeral: "",
    label: "Conclusion",
    short: "Conclusion",
    purpose: "La démarche en une phrase, le piège principal, l'ouverture.",
  },
] as const;

export const DEMARCHE_PART_IDS: readonly DemarchePartId[] = DEMARCHE_PLAN.map(
  (part) => part.id,
);

/** Index du plan (0–6), ou -1 si la section ne correspond à aucune étape. */
export function demarchePartIndex(id: DemarchePartId): number {
  return DEMARCHE_PLAN.findIndex((part) => part.id === id);
}

export function demarchePart(id: DemarchePartId): DemarchePart {
  return DEMARCHE_PLAN[demarchePartIndex(id)] ?? DEMARCHE_PLAN[0];
}

/**
 * Résolution d'une section : le champ explicite `part` gagne toujours ; à
 * défaut on reconnaît les identifiants historiques du corpus (les 43 fiches
 * antérieures au plan ont quatre sections : introduction, démarche, étiologie,
 * traitement). On ne devine jamais d'après le texte médical, seulement d'après
 * l'identifiant structurel.
 */
export function resolveSectionPart(section: {
  id: string;
  title?: string;
  part?: DemarchePartId;
}): DemarchePartId | null {
  if (section.part && DEMARCHE_PART_IDS.includes(section.part)) return section.part;
  const key = `${section.id} ${section.title ?? ""}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (/\bintroduction\b/.test(key)) return "introduction";
  if (/\bconclusion\b/.test(key)) return "conclusion";
  if (/\bsymptome\b|\bconfirmer\b/.test(key)) return "symptome";
  if (/\bgravite\b|\burgence\b/.test(key)) return "gravite";
  if (/\betiolog/.test(key)) {
    // « Démarche étiologique » précède la synthèse : l'identifiant historique
    // « etiologie » désigne la SYNTHÈSE, pas la recherche.
    return /synthese|synthèse/.test(key) || section.id === "etiologie"
      ? "synthese"
      : "etiologie";
  }
  if (/\bconduite\b|\btraitement\b|\bprise en charge\b|\breanimation\b/.test(key))
    return "conduite";
  if (/\bdemarche\b/.test(key)) return "symptome";
  return null;
}
