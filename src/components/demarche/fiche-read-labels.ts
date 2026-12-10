/**
 * Libellés de la PAGE DE LECTURE d'une fiche (variante `reading` de `FicheView`).
 *
 * Ils vivent avec le composant plutôt que dans le catalogue partagé : neuf
 * chaînes ne concernent que cette vue, et le catalogue i18n verrouille sa
 * parité dans `messages.test.ts`. Les quatre langues sont quand même servies
 * ici, sans élargir un fichier partagé pour une seule page.
 */
import type { Locale } from "@/i18n/core";

export type FicheReadingLabel =
  | "toc"
  | "disclaimer"
  | "dosagePolicy"
  | "localAdaptations"
  | "adaptationSource"
  | "expandSection"
  | "collapseSection"
  | "metadataAria"
  | "keywordsAria"
  | "readingProgress";

const LABELS: Record<Locale, Record<FicheReadingLabel, string>> = {
  fr: {
    toc: "Sommaire",
    disclaimer: "Avertissement",
    dosagePolicy: "Posologies",
    localAdaptations: "Adaptations locales",
    adaptationSource: "Source",
    expandSection: "Déplier la section",
    collapseSection: "Replier la section",
    metadataAria: "Avertissement et traçabilité de la fiche",
    keywordsAria: "Repères essentiels de la fiche",
    readingProgress: "Progression de lecture",
  },
  en: {
    toc: "Contents",
    disclaimer: "Disclaimer",
    dosagePolicy: "Dosage policy",
    localAdaptations: "Local adaptations",
    adaptationSource: "Source",
    expandSection: "Expand section",
    collapseSection: "Collapse section",
    metadataAria: "Sheet disclaimer and traceability",
    keywordsAria: "Key points of the sheet",
    readingProgress: "Reading progress",
  },
  es: {
    toc: "Índice",
    disclaimer: "Aviso",
    dosagePolicy: "Posologías",
    localAdaptations: "Adaptaciones locales",
    adaptationSource: "Fuente",
    expandSection: "Desplegar la sección",
    collapseSection: "Plegar la sección",
    metadataAria: "Aviso y trazabilidad de la ficha",
    keywordsAria: "Puntos clave de la ficha",
    readingProgress: "Progreso de lectura",
  },
  pt: {
    toc: "Índice",
    disclaimer: "Aviso",
    dosagePolicy: "Posologias",
    localAdaptations: "Adaptações locais",
    adaptationSource: "Fonte",
    expandSection: "Expandir a secção",
    collapseSection: "Recolher a secção",
    metadataAria: "Aviso e rastreabilidade da ficha",
    keywordsAria: "Pontos-chave da ficha",
    readingProgress: "Progresso de leitura",
  },
};

export function readingLabel(locale: Locale, key: FicheReadingLabel): string {
  return LABELS[locale]?.[key] ?? LABELS.fr[key];
}

/** Préfixe de la ligne « Révision : date », typographie propre à chaque langue. */
const REVISION_PREFIX: Record<Locale, string> = {
  fr: "Révision : ",
  en: "Updated: ",
  es: "Revisión: ",
  pt: "Revisão: ",
};

export function revisionText(locale: Locale, date: string): string {
  return (REVISION_PREFIX[locale] ?? REVISION_PREFIX.fr) + date;
}
