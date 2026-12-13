/**
 * « Ma collection » — logique PURE de la boucle de collection (Lot 15).
 *
 * Le journal `fichesRead` (slug → jour ISO local `YYYY-MM-DD`, écrit par
 * `creditFicheRead`, src/state/fiche-read.ts) est la seule source : ce module
 * ne lit rien d'autre, ne contacte aucun serveur et n'importe ni React ni
 * Zustand ni alias `@/`. Il est directement testable sous
 * `node --experimental-strip-types`.
 *
 * Aucune valeur n'est inventée : une date illisible est IGNORÉE (elle ne compte
 * ni dans le total ni dans `firstReadAt`) plutôt que corrigée silencieusement.
 * Les fenêtres « cette semaine » et « ce mois » sont des fenêtres de JOUR CIVIL
 * LOCAL, bornées à aujourd'hui : une lecture datée dans le futur (horloge
 * déréglée) reste au total mais n'entre dans aucune fenêtre.
 *
 * Convention de semaine : lundi 00:00 → dimanche 23:59 (semaine civile
 * française). Elle est volontairement locale au module : la clé `weeklyXp` du
 * store suit sa propre convention (`YYYY-Wn`), la collection ne prétend pas
 * additionner des XP.
 */

/** Journal persisté : slug de fiche → jour de lecture `YYYY-MM-DD`. */
export type FicheReadLog = Readonly<Record<string, string>>;

export type CollectionStats = {
  /** Fiches réellement datées (les entrées illisibles sont ignorées). */
  total: number;
  /** Fiches lues dans la semaine civile en cours (lundi → dimanche). */
  thisWeek: number;
  /** Fiches lues dans le mois civil en cours. */
  thisMonth: number;
  /** Date de la toute première lecture (`YYYY-MM-DD`), `null` si aucune. */
  firstReadAt: string | null;
};

export type CollectionMilestone = {
  target: number;
  reached: boolean;
  /** Fiches encore nécessaires pour atteindre le jalon (`0` s'il est atteint). */
  remaining: number;
};

export type ReadFiche = {
  slug: string;
  /** Jour de lecture `YYYY-MM-DD`. */
  date: string;
};

/** Jalons affichés par la page `/collection` (1, 5, 10, 25, 50 fiches). */
export const COLLECTION_MILESTONES: readonly number[] = [1, 5, 10, 25, 50];

type DayParts = { year: number; month: number; day: number };

/** `YYYY-MM-DD` strict et réel (2026-02-30 est rejeté, pas normalisé). */
function parseDayKey(value: unknown): DayParts | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/** Rang comparable d'un jour (`AAAAMMJJ`) — comparaison entière, sans fuseau. */
function dayRank(parts: DayParts): number {
  return parts.year * 10_000 + parts.month * 100 + parts.day;
}

function localDayRank(date: Date): number {
  return date.getFullYear() * 10_000 + (date.getMonth() + 1) * 100 + date.getDate();
}

/** Lundi 00:00 de la semaine civile contenant `date`. */
function weekStartRank(date: Date): number {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const offset = (start.getDay() + 6) % 7; // lundi = 0 … dimanche = 6
  start.setDate(start.getDate() - offset);
  return localDayRank(start);
}

function toDate(value: number | Date | undefined): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

function validEntries(fichesRead: FicheReadLog): { slug: string; date: string; rank: number }[] {
  const entries: { slug: string; date: string; rank: number }[] = [];
  const log = fichesRead && typeof fichesRead === "object" ? fichesRead : {};
  for (const [rawSlug, rawDate] of Object.entries(log)) {
    const slug = typeof rawSlug === "string" ? rawSlug.trim() : "";
    if (!slug) continue;
    const parts = parseDayKey(rawDate);
    if (!parts) continue;
    entries.push({ slug, date: rawDate.trim(), rank: dayRank(parts) });
  }
  return entries;
}

/**
 * Compteurs de collection. `now` est explicite (défaut : horloge courante) pour
 * que la semaine et le mois soient vérifiables à la minute près. Un `now`
 * invalide laisse les fenêtres à 0 (total et `firstReadAt` restent exacts).
 */
export function collectionStats(
  fichesRead: FicheReadLog,
  now: number | Date = Date.now(),
): CollectionStats {
  const current = toDate(now);
  const today = current ? localDayRank(current) : null;
  const weekStart = current ? weekStartRank(current) : null;
  const monthStart = current
    ? current.getFullYear() * 10_000 + (current.getMonth() + 1) * 100 + 1
    : null;

  let total = 0;
  let thisWeek = 0;
  let thisMonth = 0;
  let firstReadAt: string | null = null;

  for (const entry of validEntries(fichesRead)) {
    total += 1;
    if (firstReadAt === null || entry.date < firstReadAt) firstReadAt = entry.date;
    if (today === null || weekStart === null || monthStart === null) continue;
    if (entry.rank > today) continue;
    if (entry.rank >= weekStart) thisWeek += 1;
    if (entry.rank >= monthStart) thisMonth += 1;
  }

  return { total, thisWeek, thisMonth, firstReadAt };
}

/**
 * Jalons atteints / restants. `total` invalide est ramené à 0 ; l'ordre de
 * `targets` est conservé (aucun tri implicite).
 */
export function collectionMilestones(
  total: number,
  targets: readonly number[] = COLLECTION_MILESTONES,
): CollectionMilestone[] {
  const safeTotal = Number.isFinite(total) ? Math.max(0, Math.floor(total)) : 0;
  return targets
    .filter((target) => Number.isFinite(target) && target > 0)
    .map((target) => {
      const goal = Math.floor(target);
      return {
        target: goal,
        reached: safeTotal >= goal,
        remaining: Math.max(0, goal - safeTotal),
      };
    });
}

/**
 * Fiches lues, de la plus récente à la plus ancienne. Tri déterministe : date
 * décroissante puis slug croissant (jamais `localeCompare`, dont l'ordre dépend
 * de l'environnement). Le journal d'entrée n'est jamais muté.
 */
export function readFichesList(fichesRead: FicheReadLog): ReadFiche[] {
  const list = validEntries(fichesRead).map(({ slug, date }) => ({ slug, date }));
  return list.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    if (a.slug === b.slug) return 0;
    return a.slug < b.slug ? -1 : 1;
  });
}

/* -------------------------------------------------------------------------- */
/* Titre lisible dérivé du slug (aucun fetch, aucun contenu chargé)           */
/* -------------------------------------------------------------------------- */

/**
 * Noms propres (éponymes médicaux) : capitalisés même au milieu du titre. Le
 * reste suit la casse de phrase française (« État de choc », « HTA essentielle »).
 */
const PROPER_NOUNS = new Set(["hodgkin", "vaquez", "quincke"]);

/** Sigles médicaux fréquents : rendus en capitales plutôt qu'en « Hta ». */
const ACRONYMS = new Set([
  "aai",
  "aomi",
  "avc",
  "bpco",
  "dx",
  "geu",
  "hrp",
  "hta",
  "llc",
  "lmc",
  "map",
  "oap",
  "orl",
  "ptai",
  "rgo",
  "tm",
  "vih",
]);

/**
 * Accents et abréviations des slugs existants. Un mot absent de cette table est
 * simplement capitalisé : on n'invente jamais d'accent sur un mot inconnu.
 */
const WORDS: Record<string, string> = {
  acidocetose: "acidocétose",
  adenopathie: "adénopathie",
  aigue: "aiguë",
  aigues: "aiguës",
  alveolite: "alvéolite",
  amenorrhee: "aménorrhée",
  anemies: "anémies",
  anevrisme: "anévrisme",
  arret: "arrêt",
  bil: "biliaire",
  bouffee: "bouffée",
  brulures: "brûlures",
  cerebrale: "cérébrale",
  congenitale: "congénitale",
  conjugue: "conjugué",
  cranien: "crânien",
  cutanees: "cutanées",
  cutaneo: "cutanéo",
  decubitus: "décubitus",
  delirante: "délirante",
  delivrance: "délivrance",
  deshydratation: "déshydratation",
  detresse: "détresse",
  developpement: "développement",
  diabete: "diabète",
  diarrhee: "diarrhée",
  doul: "douloureux",
  drepanocytose: "drépanocytose",
  duodenal: "duodénal",
  dyspnee: "dyspnée",
  ecoulement: "écoulement",
  ectoparasitoses: "ectoparasitoses",
  eclampsie: "éclampsie",
  eczema: "eczéma",
  endometre: "endomètre",
  epanchement: "épanchement",
  epaule: "épaule",
  epilepsies: "épilepsies",
  epistaxis: "épistaxis",
  erythemes: "érythèmes",
  etat: "état",
  etrangers: "étrangers",
  exophtalmie: "exophtalmie",
  femur: "fémur",
  ferme: "fermé",
  fievre: "fièvre",
  fievres: "fièvres",
  foeto: "fœto",
  genitale: "génitale",
  goitre: "goître",
  grele: "grêle",
  hematome: "hématome",
  hematurie: "hématurie",
  hemo: "hémorragie",
  hemolytiques: "hémolytiques",
  hemophilie: "hémophilie",
  hemoptysie: "hémoptysie",
  hemorragie: "hémorragie",
  hemorragies: "hémorragies",
  hemorragique: "hémorragique",
  hepatites: "hépatites",
  hepatomegalie: "hépatomégalie",
  herpes: "herpès",
  hydrocephalie: "hydrocéphalie",
  hypercalcemies: "hypercalcémies",
  hyperkaliemie: "hyperkaliémie",
  hyperthyroidie: "hyperthyroïdie",
  hypoglycemie: "hypoglycémie",
  hypokaliemie: "hypokaliémie",
  hypothyroidie: "hypothyroïdie",
  ictere: "ictère",
  insuff: "insuffisance",
  intracranien: "intracrânien",
  ischemie: "ischémie",
  ischemique: "ischémique",
  laryngee: "laryngée",
  leucemie: "leucémie",
  leucorrhee: "leucorrhée",
  machoires: "mâchoires",
  mat: "maternelle",
  mediastinal: "médiastinal",
  mediastinite: "médiastinite",
  medullaire: "médullaire",
  meningee: "méningée",
  meningites: "méningites",
  mi: "membres inférieurs",
  myelomes: "myélomes",
  neonatales: "néonatales",
  neonatal: "néonatal",
  nephretique: "néphrétique",
  nephritique: "néphritique",
  nephrotiques: "néphrotiques",
  nevroses: "névroses",
  oedemes: "œdèmes",
  oeil: "œil",
  osteoarticulaire: "ostéoarticulaire",
  oxycarbonee: "oxycarbonée",
  pancreatite: "pancréatite",
  pericardites: "péricardites",
  peritonite: "péritonite",
  poliomyelite: "poliomyélite",
  polynevrites: "polynévrites",
  prematurite: "prématurité",
  pulm: "pulmonaire",
  renale: "rénale",
  resp: "respiratoire",
  retrecissement: "rétrécissement",
  retinopathie: "rétinopathie",
  rhumatoide: "rhumatoïde",
  schizophrenie: "schizophrénie",
  splenomegalie: "splénomégalie",
  surrenale: "surrénale",
  tetanos: "tétanos",
  typhoides: "typhoïdes",
  ulcere: "ulcère",
  ulceres: "ulcères",
  uretre: "urètre",
  uterines: "utérines",
  uterus: "utérus",
  va: "voies aériennes",
  vesiculaire: "vésiculaire",
  abdo: "abdominal",
};

/**
 * Composés dont le trait d'union porte du sens : rendus en un seul mot.
 * La clé est `premier-deuxième` en minuscules.
 */
const COMPOUNDS: Record<string, string> = {
  "nouveau-ne": "nouveau-né",
  "post-partum": "post-partum",
  "acido-basique": "acido-basique",
  "broncho-pulmonaire": "broncho-pulmonaire",
  "broncho-alveolite": "broncho-alvéolite",
  "foeto-mat": "fœto-maternelle",
  "cutaneo-muqueuses": "cutanéo-muqueuses",
};

function capitalize(word: string): string {
  if (!word) return "";
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * Titre lisible d'un slug : `eclampsie` → « Éclampsie », `etat-de-choc` →
 * « État de choc ». Fonction PURE et déterministe (aucune donnée chargée) :
 * casse de phrase française, accents connus restaurés, sigles conservés.
 * Un slug vide rend une chaîne vide — l'appelant décide alors quoi afficher.
 */
export function slugToTitle(slug: string): string {
  const raw = typeof slug === "string" ? slug.trim() : "";
  if (!raw) return "";
  const tokens = raw
    .replace(/_/g, "-")
    .split(/[-\s]+/)
    .filter(Boolean);
  const words: string[] = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    const lower = token.toLowerCase();
    const next = index + 1 < tokens.length ? tokens[index + 1].toLowerCase() : "";
    const compound = next ? COMPOUNDS[lower + "-" + next] : undefined;
    if (compound) {
      // Phrase française : seul le premier mot du titre est capitalisé.
      words.push(index === 0 ? capitalize(compound) : compound);
      index += 1;
      continue;
    }
    if (/^\d+$/.test(lower)) {
      // Suffixe d'identifiant (`DX-THORAX-001`) : retiré, ce n'est pas un mot.
      if (!/^0\d+$/.test(lower)) words.push(lower);
      continue;
    }
    if (ACRONYMS.has(lower)) {
      words.push(lower.toUpperCase());
      continue;
    }
    // Slug déjà en capitales : sigle court conservé, mot long re-capitalisé.
    if (token.length > 1 && token === token.toUpperCase() && /[A-Z]/.test(token)) {
      words.push(token.length <= 4 ? token : capitalize(WORDS[lower] ?? lower));
      continue;
    }
    const word = WORDS[lower] ?? lower;
    if (index === 0 || PROPER_NOUNS.has(lower)) {
      words.push(capitalize(word));
      continue;
    }
    // Au milieu du titre, les mots restent en minuscules (casse de phrase
    // française) — y compris les expansions de sigle (`mi` → « membres
    // inférieurs »). Un accent, lui, ne change jamais la casse.
    words.push(word);
  }
  return words.join(" ");
}
