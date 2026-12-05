export type ClinicalInsight = {
  title: string;
  message: string;
  priority: "low" | "medium" | "high";
};

/**
 * Repère de progression calculé à partir de données réelles (XP et nombre de
 * cas terminés). Ce n'est ni une analyse clinique ni une prédiction : le texte
 * reste volontairement générique et ne fabrique aucun cas, aucune statistique
 * et aucune recommandation de contenu.
 */
export function generateClinicalInsight(xp: number, completed: number): ClinicalInsight {
  if (completed < 5) {
    return {
      title: "Consolider les bases",
      message:
        "Termine quelques cas fondamentaux pour installer les réflexes de raisonnement.",
      priority: "medium",
    };
  }

  if (xp > 2000) {
    return {
      title: "Progression avancée",
      message:
        "Ton volume de pratique est déjà élevé : vise maintenant les diagnostics complexes et les cas transversaux.",
      priority: "high",
    };
  }

  return {
    title: "Progression régulière",
    message:
      "Continue à alterner cas, révisions et lectures de fiches pour garder ce rythme.",
    priority: "low",
  };
}
