/**
 * Catalogue des badges. Chaque `detail` décrit EXACTEMENT la règle appliquée par
 * `unlockBadges` (src/state/store.ts) — mêmes seuils, même comptage (L4-4 :
 * questions uniques, module entièrement vu, précision cardio sur 6 questions
 * minimum). Modifier une règle impose de modifier le libellé dans le même lot.
 */
export const BADGE_CATALOG = [
  { id: "firstStep", title: "Premier pas", detail: "Ta première question répondue." },
  { id: "streak7", title: "Garde de 7 jours", detail: "Série quotidienne d'une semaine." },
  { id: "q100", title: "Centurion", detail: "100 questions uniques répondues." },
  { id: "firstCase", title: "Premier cas", detail: "Un dossier clinique mené à terme." },
  {
    id: "cardio90",
    title: "Cœur sûr",
    detail: "90 % de réussite en cardiologie, sur au moins 6 questions vues.",
  },
  {
    id: "modules5",
    title: "Cinq stations",
    detail: "Cinq modules entièrement parcourus (toutes leurs questions vues).",
  },
  { id: "firstImport", title: "Bibliothécaire", detail: "Premier module JSON accepté." },
  { id: "diagnostic", title: "Clinicien", detail: "Démarche diagnostique complète." },
  { id: "reviewer", title: "Mémoire vive", detail: "20 révisions espacées réussies." },
  {
    id: "tropical",
    title: "Côte Est",
    detail: "Médecine tropicale : au moins 6 questions vues.",
  },
  { id: "exam", title: "Blanc réussi", detail: "Examen blanc à 70 % ou plus." },
] as const;

export type BadgeId = (typeof BADGE_CATALOG)[number]["id"];
