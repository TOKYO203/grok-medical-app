/**
 * Catalogue des valeurs biologiques de référence.
 *
 * Chaque fiche est un fichier JSON de `data/valeurs-reference/`. Le schéma est
 * volontairement documentaire : au-delà de l'intervalle de référence, une fiche
 * porte les indications du dosage, les conditions de prélèvement, les seuils
 * d'alerte et les conversions d'unités — ce sont ces éléments qui rendent
 * l'outil utilisable au chevet du patient.
 */

export type ReferenceRange = {
  label: string;
  unit: string;
  min: number | null;
  max: number | null;
  note?: string;
};

/**
 * Seuils d'alerte (« valeurs critiques ») : au-delà, le résultat doit être
 * communiqué sans délai au clinicien. Ce ne sont pas des seuils décisionnels
 * (transfusion, dialyse…) : ceux-ci dépendent du terrain.
 */
export type ReferenceCritical = {
  low?: number | null;
  high?: number | null;
  unit?: string;
  note?: string;
};

/** Conditions pré-analytiques : la première cause d'erreur au laboratoire. */
export type ReferenceSample = {
  /** Jeûne attendu, ex. « 8 à 12 h ». */
  fasting?: string;
  /** Tube / anticoagulant, ex. « EDTA (NFS) ». */
  tube?: string;
  /** Moment du prélèvement, ex. « le matin ». */
  timing?: string;
  /** Pièges pré-analytiques à connaître. */
  precautions?: string[];
};

/**
 * Conversion d'unité : `valeur (from) × factor = valeur (to)`.
 * Exemple : 1 mmol/L de glucose × 18 = 18 mg/dL.
 */
export type ReferenceConversion = {
  from: string;
  to: string;
  factor: number;
  note?: string;
};

export type ReferenceValue = {
  id: string;
  name: string;
  abbreviation?: string;
  category: string;
  subcategory?: string;
  ranges: ReferenceRange[];
  /** Pourquoi / quand doser ce paramètre. */
  indications?: string[];
  sample?: ReferenceSample;
  critical?: ReferenceCritical;
  interpretationLow?: string;
  interpretationHigh?: string;
  conversions?: ReferenceConversion[];
  /** Identifiants d'autres fiches à consulter dans la même démarche. */
  related?: string[];
  sources: { label: string; url?: string }[];
};

export type ReferenceCategory = {
  id: string;
  label: string;
  count: number;
};

type ReferenceCategoryIndex = { categories: ReferenceCategory[] };

/** Les compteurs de l'index sont recalculés depuis les fiches (pas de dérive). */
export function listCategories(): ReferenceCategory[] {
  const index = import.meta.glob<{ default: ReferenceCategoryIndex }>(
    "./data/valeurs-reference/_index.json",
    { eager: true },
  );
  const entry = Object.values(index)[0];
  const declared = entry?.default.categories ?? [];
  const values = loadAllValues();
  return declared
    .map((category) => ({
      ...category,
      count: values.filter((value) => value.category === category.id).length,
    }))
    .filter((category) => category.count > 0);
}

export function loadCategoryValues(categoryId: string): ReferenceValue[] {
  const modules = import.meta.glob<{ default: { values: ReferenceValue[] } }>(
    "./data/valeurs-reference/*.json",
    { eager: true },
  );
  for (const [path, mod] of Object.entries(modules)) {
    if (path.includes(`/${categoryId}.json`) && !path.includes("_index")) {
      return mod.default.values ?? [];
    }
  }
  return [];
}

export function loadAllValues(): ReferenceValue[] {
  const modules = import.meta.glob<{ default: { values: ReferenceValue[] } }>(
    "./data/valeurs-reference/*.json",
    { eager: true },
  );
  const all: ReferenceValue[] = [];
  for (const [path, mod] of Object.entries(modules)) {
    if (path.includes("_index")) continue;
    all.push(...(mod.default.values ?? []));
  }
  return all;
}

/** Normalise accents, casse et espaces pour une recherche tolérante. */
export function normalizeSearch(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Recherche plein texte : nom, abréviation, catégorie, indications, unités,
 * pièges de prélèvement et interprétations. « glycemie » trouve « Glycémie ».
 */
export function filterValues(values: ReferenceValue[], query: string): ReferenceValue[] {
  const q = normalizeSearch(query);
  if (!q) return values;
  return values.filter((value) => {
    const haystack = [
      value.name,
      value.abbreviation ?? "",
      value.category,
      value.subcategory ?? "",
      ...(value.indications ?? []),
      value.sample?.fasting ?? "",
      value.sample?.tube ?? "",
      value.sample?.timing ?? "",
      ...(value.sample?.precautions ?? []),
      ...value.ranges.map((range) => `${range.label} ${range.unit} ${range.note ?? ""}`),
      value.interpretationLow ?? "",
      value.interpretationHigh ?? "",
      value.critical?.note ?? "",
    ].join(" ");
    return normalizeSearch(haystack).includes(q);
  });
}

export function hasCritical(value: ReferenceValue): boolean {
  return value.critical?.low != null || value.critical?.high != null;
}

/** Nombre de fiches portant au moins un seuil d'alerte. */
export function countCritical(values: ReferenceValue[]): number {
  return values.filter(hasCritical).length;
}

export function findValueById(values: ReferenceValue[], id: string): ReferenceValue | undefined {
  return values.find((value) => value.id === id);
}
