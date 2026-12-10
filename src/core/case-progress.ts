/**
 * L2-2 — compteurs d'un dossier clinique, dérivés du nombre RÉEL de décisions.
 *
 * Une session de reprise peut avoir été écrite avant que `picked` ne soit
 * persisté : après un rechargement sur une décision déjà répondue, la même
 * réponse était comptée une seconde fois et `correct/asked` pouvait dépasser
 * le nombre de décisions. L'affichage et l'XP passent donc par ce garde-fou :
 * `asked` ne dépasse jamais `qCount`, et `correct` ne dépasse jamais `asked`.
 */
export type CaseProgressCounts = {
  asked: number;
  correct: number;
  total: number;
};

function nonNegativeInteger(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

export function caseProgressCounts(input: {
  asked: number;
  correct: number;
  qCount: number;
}): CaseProgressCounts {
  const total = nonNegativeInteger(input.qCount);
  const asked = Math.min(nonNegativeInteger(input.asked), total);
  const correct = Math.min(nonNegativeInteger(input.correct), asked);
  return { asked, correct, total };
}
