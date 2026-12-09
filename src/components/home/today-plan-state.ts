/**
 * État réel de l'étape « Réviser » du Plan du jour (UX-01B).
 *
 * Le bug d'origine : `reviewDone = due === 0` affichait « Fait » même quand
 * aucune carte n'avait été révisée. Un compte neuf ou une journée sans carte
 * due n'est pas une révision terminée. Ce module isole la dérivation (pure,
 * testable) et le comptage des révisions réellement faites aujourd'hui, sans
 * ajouter le moindre stockage.
 *
 * UX-01B / M2 — pourquoi la preuve de révision doit venir du MODE :
 * `recordAnswer` (src/state/store.ts) appelle `applyReview` pour TOUS les modes
 * (leçon, examen blanc, revue). Une réponse en leçon incrémente donc
 * `repetitions` et pose `lastReview` exactement comme une révision : l'état de
 * progression seul ne peut pas distinguer « j'ai répondu en cours » de « j'ai
 * révisé mes cartes dues ». Le seul signal persistant qui porte le mode est la
 * file de synchronisation (`syncQueue`, persistée telle quelle) : `recordAnswer`
 * y écrit un événement `REVIEW_COMPLETED` (payload `{ deckId, questionId, mode }`)
 * uniquement quand `mode === "revue"`, sinon `QUESTION_ANSWERED`.
 * `countReviewedToday` exige donc cet événement — c'est la preuve, bornée au
 * jour local, que la réponse vient bien de la revue. Aucun champ persisté
 * ajouté, aucune migration : la file existe déjà pour la synchronisation cloud.
 */

export type ReviewState = "unavailable" | "none-due" | "completed" | "due";

export type ReviewStateInput = {
  /**
   * Le corpus débloqué contient au moins une question — indépendamment de la
   * session du jour. Ne pas confondre avec « la session propose au moins une
   * question » : un compte ayant tout vu n'a rien de dû ni de neuf aujourd'hui
   * alors que son corpus est plein (état `none-due`, jamais `unavailable`).
   */
  hasContent: boolean;
  /** Cartes réellement dues à l'instant (prédicat de la revue). */
  dueCount: number;
  /** Révisions faites aujourd'hui AU SENS STRICT (mode revue), cf. plus bas. */
  reviewedToday: number;
};

/**
 * Quatre états distincts, dans cet ordre de priorité :
 *  - `unavailable` : aucune question dans le corpus ;
 *  - `due` : il reste des cartes à revoir (le compteur prime) ;
 *  - `completed` : rien de dû **et** au moins une révision de revue faite
 *    aujourd'hui (preuve mode-aware) ;
 *  - `none-due` : rien de dû, mais aucune révision prouvée — surtout pas
 *    « Fait ».
 */
export function deriveReviewState({
  hasContent,
  dueCount,
  reviewedToday,
}: ReviewStateInput): ReviewState {
  if (!hasContent) return "unavailable";
  if (dueCount > 0) return "due";
  if (reviewedToday > 0) return "completed";
  return "none-due";
}

/** Destination réelle de l'étape « Se tester ». */
export type TestAction = "library" | "exam";

/**
 * UX-01C — destination de l'étape 3 selon le corpus disponible.
 *
 * Bug d'origine : avec un corpus vide (`hasContent === false`, donc
 * `deriveReviewState` → `unavailable`), l'étape 3 portait « Maintenant » et
 * proposait « Lancer un examen blanc » vers `/examen`, alors que la page ne
 * peut servir aucune question. C'était une action impossible présentée comme
 * l'étape courante.
 *
 * La décision est isolée ici (pure, testable) plutôt qu'improvisée dans le JSX :
 *  - `library` : aucune question dans le corpus — on n'ouvre pas un examen vide,
 *    on envoie vers une route de découverte EXISTANTE (`/bibliotheque`, déjà
 *    utilisée par le hero, le plan et plusieurs pages). Aucune nouvelle route.
 *  - `exam` : au moins une question existe — comportement inchangé.
 *
 * Le paramètre est le corpus (`hasContent`), pas la session du jour : un compte
 * ayant tout vu n'a aucune question neuve ni due, mais garde un examen possible.
 *
 * Corollaire côté composant : l'étape `library` n'est pas `actionable`, donc
 * elle ne peut pas recevoir « Maintenant » ni `aria-current="step"`.
 */
export function deriveTestAction(hasContent: boolean): TestAction {
  return hasContent ? "exam" : "library";
}

/** Forme minimale d'un historique de révision (compatible `ReviewStats`). */
export type ReviewSeenStats = {
  lastReview?: number;
  repetitions?: number;
};

/** Forme minimale de la progression par deck (compatible `DeckProgress`). */
export type ReviewProgressMap = Record<
  string,
  { seen?: Record<string, ReviewSeenStats> } | undefined
>;

/** Forme minimale d'un deck : identifiant et identifiants de questions. */
export type ReviewableDeck = {
  id: string;
  questions: readonly { id: string }[];
};

/** Forme minimale d'un événement de synchronisation (compatible `SyncEvent`). */
export type ReviewEventLike = {
  type: string;
  createdAt: number;
  payload?: Record<string, unknown>;
};

/** Minuit local du jour de `now`. */
export function startOfLocalDay(now: number): number {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** Fenêtre du jour local : `[minuit inclus, minuit suivant exclu)`. */
export function localDayWindow(now: number): { start: number; end: number } {
  const start = startOfLocalDay(now);
  const next = new Date(start);
  next.setDate(next.getDate() + 1);
  return { start, end: next.getTime() };
}

/**
 * Compte les questions réellement révisées aujourd'hui en mode revue.
 *
 * Deux conditions, toutes deux nécessaires — c'est ce qui interdit un faux
 * « terminé » :
 *  1. **Preuve de mode** : un événement `REVIEW_COMPLETED` de la file de
 *     synchronisation, daté dans le jour local courant, porte le
 *     `payload.questionId`. Un événement `QUESTION_ANSWERED` (leçon, examen
 *     blanc, cases) ne prouve rien : ces modes ne sont pas de la révision.
 *  2. **État de répétition** : la carte a bien un `lastReview` enregistré dans
 *     la fenêtre du jour (`[minuit local, minuit suivant)`), `lastReview === 0`
 *     ou une date future ne comptent pas.
 *
 * `repetitions` n'est plus utilisé comme approximation du mode (c'était le
 * proxy d'avant : `>= 2`), puisque le mode est désormais connu.
 *
 * Déduplication : une question partagée par deux decks ne compte qu'une fois
 * (même règle que `pickTodayQuestions`), via l'ensemble des identifiants.
 *
 * Si la file de synchronisation était un jour purgée, le compteur retomberait
 * à 0 : l'état afficherait « rien à réviser » au lieu d'un « Fait » non prouvé —
 * le repli est donc sûr.
 */
export function countReviewedToday(
  decks: readonly ReviewableDeck[],
  progress: ReviewProgressMap,
  reviewEvents: readonly ReviewEventLike[],
  now: number = Date.now(),
): number {
  const { start, end } = localDayWindow(now);

  const provenIds = new Set<string>();
  for (const event of reviewEvents) {
    if (event.type !== "REVIEW_COMPLETED") continue;
    if (event.createdAt < start || event.createdAt >= end) continue;
    const questionId = event.payload?.questionId;
    if (typeof questionId === "string" && questionId.length > 0) provenIds.add(questionId);
  }
  if (provenIds.size === 0) return 0;

  const counted = new Set<string>();
  for (const deck of decks) {
    const seen = progress[deck.id]?.seen;
    if (!seen) continue;
    for (const question of deck.questions) {
      if (counted.has(question.id) || !provenIds.has(question.id)) continue;
      const stats = seen[question.id];
      if (!stats) continue;
      const lastReview = stats.lastReview;
      if (lastReview === undefined) continue;
      if (lastReview < start || lastReview >= end) continue;
      counted.add(question.id);
    }
  }
  return counted.size;
}
