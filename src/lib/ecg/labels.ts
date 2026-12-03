/**
 * Libellés français des métadonnées ECG.
 *
 * L'index (`_index.json`) et les fiches stockent des identifiants techniques
 * (`intro`, `flutter-auriculaire`, `torsade-de-pointes`…). Les écrans ne
 * doivent jamais les afficher bruts : un étudiant lit « Flutter auriculaire »,
 * pas « flutter-auriculaire ».
 */

export type EcgDifficulty = "intro" | "intermediate" | "advanced";

const DIFFICULTY_LABEL: Record<string, string> = {
  intro: "Découverte",
  intermediate: "Consolidation",
  advanced: "Avancé",
};

const RHYTHM_LABEL: Record<string, string> = {
  sinusal: "Rythme sinusal",
  "bradycardie-sinusale": "Bradycardie sinusale",
  "tachycardie-sinusale": "Tachycardie sinusale",
  "fibrillation-auriculaire": "Fibrillation atriale",
  "flutter-auriculaire": "Flutter auriculaire",
  "tachycardie-jonctionnelle": "Tachycardie jonctionnelle",
  "tachycardie-ventriculaire": "Tachycardie ventriculaire",
  "fibrillation-ventriculaire": "Fibrillation ventriculaire",
  "torsade-de-pointes": "Torsades de pointes",
  wpw: "Syndrome de WPW",
};

export function difficultyLabel(value: string): string {
  return DIFFICULTY_LABEL[value] ?? value;
}

export function rhythmLabel(value: string): string {
  return RHYTHM_LABEL[value] ?? value;
}
