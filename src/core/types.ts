export const COMPETENCIES = [
  "recognize",
  "semiology",
  "diagnostic_orientation",
  "diagnosis",
  "management",
  "clinical_reasoning",
  // CanMEDS
  "canmeds_expert",
  "canmeds_communicator",
  "canmeds_collaborator",
  "canmeds_leader",
  "canmeds_health_advocate",
  "canmeds_scholar",
  "canmeds_professional",
] as const;

export type Competency = (typeof COMPETENCIES)[number];

export const COMPETENCY_LABEL: Record<Competency, string> = {
  recognize: "Reconnaître",
  semiology: "Sémiologie",
  diagnostic_orientation: "Orientation",
  diagnosis: "Diagnostic",
  management: "Prise en charge",
  clinical_reasoning: "Raisonnement",
  canmeds_expert: "Expert médical",
  canmeds_communicator: "Communicateur",
  canmeds_collaborator: "Collaborateur",
  canmeds_leader: "Leader",
  canmeds_health_advocate: "Promoteur de la santé",
  canmeds_scholar: "Érudit",
  canmeds_professional: "Professionnel",
};

export type Difficulty = "base" | "avance";
export type DeckDifficulty = "intro" | "intermediate" | "advanced";
export type AccessTier = "free" | "pro";
export type AccountTier = "guest" | "free" | "pro";

export type StudyLevel =
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | "intern"
  | "resident"
  | "junior"
  | "senior"
  | "consultant"
  | "attending"
  | "other";

export const STUDY_LEVEL_LABEL: Record<StudyLevel, string> = {
  1: "1ère année",
  2: "2ème année",
  3: "3ème année",
  4: "4ème année",
  5: "5ème année",
  6: "6ème année",
  intern: "Interne",
  resident: "Résident",
  junior: "Médecin junior",
  senior: "Médecin senior",
  consultant: "Consultant",
  attending: "Chef de clinique / Attending",
  other: "Autre",
};

export type Source = {
  title: string;
  citation: string;
  organization?: string;
  year?: number;
  version?: string;
  url?: string;
  doi?: string;
  verifiedAt?: string;
};

export type Question = {
  id: string;
  prompt: string;
  choices: string[];
  /**
   * Indice de la bonne réponse. ABSENT des projections premium servies sous
   * jeton (pentest 2026-11-09, plan P2) : la correction est décidée côté
   * serveur par `POST /api/quiz/answer`. Présent uniquement pour les decks
   * gratuits publics, où la grille n'est pas un secret.
   */
  correct?: number;
  /** Explication pédagogique — même règle que `correct` (absente en premium). */
  explanation?: string;
  sources: Source[];
  difficulty: Difficulty;
  competency: Competency;
};

export type Chapter = { id: string; title: string };

export type DeckStatus = "draft" | "in_review" | "published" | "deprecated";

export const DECK_STATUS_LABEL: Record<DeckStatus, string> = {
  draft: "Brouillon",
  in_review: "En relecture",
  published: "Publié",
  deprecated: "Déprécié",
};

export type DeckReview = {
  reviewedBy: string;
  reviewerLicense?: string;
  reviewedAt: string;
  version: string;
  notes?: string;
};

export type AccessPolicy = {
  tier: AccessTier;
  entitlement: string;
};

export type DeckImportProof = {
  format: "optimus-signed-v1" | "optimus-encrypted-v1";
  envelope: string;
};

export type Deck = {
  id: string;
  deck_id: string;
  schema_version: number;
  version: string;
  title: string;
  subtitle: string;
  subject: string;
  specialty: string;
  studyYear: number;
  studyLevel?: StudyLevel;
  difficulty: DeckDifficulty;
  competencies: Competency[];
  icon: string;
  questions: Question[];
  /**
   * Nombre de questions annoncé par la projection publique (`/data/decks.json`),
   * qui ne transporte plus les questions des decks pro — le contenu est servi
   * par le garde de contenu (pentest 2026-11-09 §1). Absent = deck complet.
   */
  questionCount?: number;
  /**
   * Échantillon public de 3 questions pour un module Premium verrouillé.
   * Distinct de `questions` (qui reste vide dans la projection publique) : il
   * sert uniquement à l'aperçu gratuit, jamais à calculer la progression.
   */
  previewQuestions?: Question[];
  sources: Source[];
  access_policy: AccessPolicy;
  status?: DeckStatus;
  review?: DeckReview;
  changelog?: Array<{ date: string; change: string }>;
  chapters: Chapter[];
  imported?: boolean;
  importProof?: DeckImportProof;
  importVerified?: boolean;
  importLicenseExpiresAt?: number | null;
};

export type ReviewStats = {
  correct: number;
  wrong: number;
  lastReview: number;
  nextReview: number;
  stability: number;
  difficulty: number;
  repetitions: number;
  successes: number;
  failures: number;
};

export type DeckProgress = {
  seen: Record<string, ReviewStats>;
  completedLessons: number[];
};

export type Entitlement = {
  id: string;
  product: string;
  issuedAt: number;
  expiresAt: number | null;
};

export type LicenseReceiptPayload = {
  version: 1;
  /** Server activation row identifier. New receipts include it; legacy V1 receipts may omit it. */
  licenseId?: string;
  product: string;
  optimusId: string;
  deviceId: string;
  issuedAt: string;
  expiresAt: string | null;
};

export type LicenseReceipt = {
  payload: LicenseReceiptPayload;
  signature: {
    algorithm: "Ed25519";
    keyId: "optimus-license-v1";
    value: string;
  };
};

export type SyncEventType =
  | "QUESTION_ANSWERED"
  | "REVIEW_COMPLETED"
  | "CASE_COMPLETED"
  | "ACHIEVEMENT_UNLOCKED"
  | "CONTACT_MESSAGE";

export type SyncEvent = {
  id: string;
  type: SyncEventType;
  payload: Record<string, unknown>;
  createdAt: number;
  synced: boolean;
};

export type ContactDraft = {
  id: string;
  kind: "contact" | "bug" | "correction" | "deck" | "idea" | "school";
  body: string;
  createdAt: number;
  sent: boolean;
};

export type CoverId =
  | "hautes-terres"
  | "baobab"
  | "canal"
  | "clinique"
  | "tsingy"
  | "ocean"
  | "rizieres"
  | "custom";

export type Profile = {
  displayName: string;
  optimusId: string;
  deviceId: string;
  /** Accès administrateur accordé par l'allowlist serveur (jamais persisté par un client seul). */
  admin?: boolean;
  tier: AccountTier;
  studyYear: number;
  studyLevel?: StudyLevel;
  country: string;
  faculty: string;
  goal: string;
  prioritySubjects: string[];
  avatar: string;
  avatarDataUrl: string | null;
  cover: CoverId;
  coverDataUrl: string | null;
  onboarded: boolean;
};

export type CaseStepReveal = { kind: "reveal"; title: string; body: string };
export type CaseStepQuestion = {
  kind: "question";
  prompt: string;
  choices: string[];
  correct: number;
  explanation: string;
};
export type CaseStep = CaseStepReveal | CaseStepQuestion;

/** Contenus liés à un dossier clinique (liens « Approfondir » du débrief). */
export type CaseRelated = {
  /** Slugs du manifeste public des fiches de nosographie. */
  pathologySlugs?: string[];
  /** Identifiants des decks du catalogue intégré. */
  deckIds?: string[];
};

export type ClinicalCase = {
  id: string;
  title: string;
  specialty: string;
  studyYear: number;
  studyLevel?: StudyLevel;
  difficulty: string;
  summary: string;
  patient: { age: number; sex: string; context: string };
  steps: CaseStep[];
  diagnosis: string;
  management: string;
  /** Piège classique du dossier — mis en avant dans le débrief final. */
  pitfall?: string;
  /** Clé de mémorisation du dossier — synthèse du débrief final. */
  keyTakeaway?: string;
  /** Maillage fiche ↔ deck ↔ dossier, servi en fin de parcours. */
  related?: CaseRelated;
  sources: Source[];
  access?: AccessTier;
};

export type DiagnosticStep = {
  id: string;
  title: string;
  lead: string;
  prompt: string;
  choices: string[];
  /**
   * Indice de la bonne décision. ABSENT des projections premium servies sous
   * jeton (pentest 2026-11-09, plan P2) — correction serveur via
   * `POST /api/quiz/answer`.
   */
  correct?: number;
  /** Explication pédagogique — même règle que `correct` (absente en premium). */
  explanation?: string;
};

export type DiagnosticCase = {
  id: string;
  title: string;
  specialty: string;
  vignette: string;
  steps: DiagnosticStep[];
  synthesis: string;
};

/** Niveau de confiance déclaré avant la révélation du diagnostic (calibration). */
export type CaseConfidenceValue = "hesitant" | "sure" | "certain";

/** Issue déclarée après la révélation du diagnostic — nourrit les statistiques de calibration. */
export type CaseHypothesisOutcome = "correct" | "partial" | "wrong";

/** Dossier clinique en cours — permet de reprendre un cas interrompu. */
export type CaseSession = {
  caseId: string;
  cursor: number;
  correct: number;
  asked: number;
  /**
   * L2-2 — choix déjà fait sur la décision courante (index dans `choices`).
   * Persisté pour qu'un rechargement sur une question déjà répondue ne
   * réincrémente pas `asked`/`correct` : l'écran doit se restaurer « révélé ».
   */
  picked: number | null;
  hypothesis: string;
  confidence: CaseConfidenceValue | null;
  committed: boolean;
  updatedAt: number;
};

/**
 * Lot 13 — journal des fiches lues : slug → jour ISO (`YYYY-MM-DD`).
 *
 * Une entrée par fiche : c'est la preuve qui empêche une relecture de créditer
 * une deuxième fois l'XP de lecture.
 */
export type FicheReadLog = Record<string, string>;

/** Hypothèse engagée avant la révélation du diagnostic — historique de calibration. */
export type CaseHypothesis = {
  caseId: string;
  hypothesis: string;
  confidence: CaseConfidenceValue | null;
  createdAt: number;
  outcome?: CaseHypothesisOutcome | null;
};
