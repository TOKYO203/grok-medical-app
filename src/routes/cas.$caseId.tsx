import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  FileText,
  History,
  Lightbulb,
  Lock,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { MedicalSources, ReportContentError } from "@/components/content-trust";
import { OptimusAnalysisPanel } from "@/components/ai/OptimusAnalysisPanel";
import { Page, Shell } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { CLINICAL_CASES, getBuiltinDeck, getCase, useCatalogVersion } from "@/content/catalog";
import { PRICES_MGA, formatPrice } from "@/content/pricing";
import { caseXp } from "@/core/quiz-engine";
import { caseProgressCounts } from "@/core/case-progress";
import { hasEntitlement, useOptimus } from "@/state/store";
import { specialtyPackProduct } from "@/lib/library/content-index";
import type { ClinicalCase } from "@/core/types";
import { premiumSpecialtyIdFor, type PremiumSpecialtyId } from "@/content/purchase-order";
import { isTrialActive, trialRemainingDays } from "@/lib/premium-trial";
import { track } from "@/lib/analytics/client";
import { pathologyEntry } from "@/lib/pathologies/manifest";
import { cn } from "@/lib/utils";
import { useI18n } from "@/i18n";

export const Route = createFileRoute("/cas/$caseId")({ component: CasePlay });

/**
 * Remontage par dossier — « Enregistrer et enchaîner » navigue vers la MÊME
 * route avec un autre `caseId`. L'état du lecteur (`cursor`, `correct`,
 * `asked`, `picked`, `hypothesis`, `committed`, `appliedResume`) vit dans le
 * composant : sans remontage, le nouveau dossier s'afficherait à l'étape de
 * l'ancien, l'étape « Engagez votre hypothèse » serait sautée, le score
 * pourrait dépasser le nombre de décisions et la session serait réécrite sous
 * le mauvais identifiant. La `key` force un composant neuf par dossier, donc
 * une reprise lue sur `caseSessions[caseId]` du NOUVEAU dossier.
 */
function CasePlay() {
  const { caseId } = Route.useParams();
  return <CasePlayer key={caseId} />;
}

/** Étiquettes de calibration : issue déclarée face au diagnostic révélé. */
const OUTCOME_LABEL_KEY: Record<string, string> = {
  correct: "casDetail.outcome.correct",
  partial: "casDetail.outcome.partial",
  wrong: "casDetail.outcome.wrong",
};

/** Options d'auto-évaluation présentées après la révélation du diagnostic. */
const OUTCOMES = [
  { value: "correct", labelKey: "casDetail.choice.correct" },
  { value: "partial", labelKey: "casDetail.choice.partial" },
  { value: "wrong", labelKey: "casDetail.choice.wrong" },
] as const;

/** Étiquettes de confiance indexées par valeur (historique des hypothèses). */
const CONFIDENCE_LABEL_KEY: Record<string, string> = {
  hesitant: "cas.calibration.hesitant",
  sure: "cas.calibration.sure",
  certain: "cas.calibration.certain",
};

/**
 * Calibration de confiance : trois niveaux, assez pour se situer sans figer
 * la réponse. L’étiquette choisie est rejouée dans le débrief final.
 */
const CONFIDENCE = [
  { value: "hesitant", labelKey: "cas.calibration.hesitant" },
  { value: "sure", labelKey: "cas.calibration.sure" },
  { value: "certain", labelKey: "cas.calibration.certain" },
] as const;

/**
 * Durée estimée du dossier : environ 30 s par révélation et 1 min par
 * décision, plancher de 2 min — de quoi choisir son cas selon son temps.
 */
function caseDurationMinutes(clinical: ClinicalCase): number {
  const decisions = clinical.steps.filter((step) => step.kind === "question").length;
  const reveals = clinical.steps.length - decisions;
  return Math.max(2, Math.ceil(reveals * 0.5 + decisions));
}

function CasePlayer() {
  // Re-render dès que le catalogue distant arrive (accès direct à l'URL).
  useCatalogVersion();
  const { t } = useI18n();
  const { caseId } = Route.useParams();
  const clinical = getCase(caseId);
  const navigate = useNavigate();
  const completeCase = useOptimus((s) => s.completeCase);
  const done = useOptimus((s) => s.casesCompleted);
  const entitlements = useOptimus((s) => s.entitlements);
  const premiumTrial = useOptimus((s) => s.premiumTrial);
  const hydrated = useOptimus((s) => s.hydrated);
  const caseHypotheses = useOptimus((s) => s.caseHypotheses);
  const saveCaseSession = useOptimus((s) => s.saveCaseSession);
  const recordCaseHypothesis = useOptimus((s) => s.recordCaseHypothesis);
  const assessCaseHypothesis = useOptimus((s) => s.assessCaseHypothesis);
  const [cursor, setCursor] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [correct, setCorrect] = useState(0);
  const [asked, setAsked] = useState(0);
  const [hypothesis, setHypothesis] = useState("");
  const [confidence, setConfidence] = useState<(typeof CONFIDENCE)[number] | null>(null);
  const [committed, setCommitted] = useState(false);
  const [appliedResume, setAppliedResume] = useState(false);
  const [resumedCursor, setResumedCursor] = useState<number | null>(null);

  const qCount = useMemo(
    () => clinical?.steps.filter((s) => s.kind === "question").length ?? 0,
    [clinical],
  );
  // L2-2 — compteurs bornés par le nombre de décisions : une session héritée
  // (ou un double comptage) ne peut plus afficher 4/3 ni créditer un XP gonflé.
  const progress = caseProgressCounts({ asked, correct, qCount });

  /**
   * Phase 2 — reprise : le store s'hydrate APRÈS le premier rendu ; la session
   * sauvegardée n'est donc appliquée qu'une fois, quand elle existe. Un dossier
   * déjà terminé n'a pas de session (elle est nettoyée par completeCase).
   */
  useEffect(() => {
    if (!hydrated || appliedResume) return;
    setAppliedResume(true);
    const saved = useOptimus.getState().caseSessions[caseId];
    if (!saved) return;
    setCursor(saved.cursor);
    setCorrect(saved.correct);
    setAsked(saved.asked);
    // L2-2 — restaure le choix déjà fait : sans lui, la question réapparaissait
    // vierge et la réponse était comptée une seconde fois.
    const savedStep = clinical?.steps[saved.cursor];
    const restoredPicked =
      typeof saved.picked === "number" &&
      savedStep?.kind === "question" &&
      saved.picked < savedStep.choices.length
        ? saved.picked
        : null;
    setPicked(restoredPicked);
    setHypothesis(saved.hypothesis);
    setConfidence(CONFIDENCE.find((level) => level.value === saved.confidence) ?? null);
    setCommitted(saved.committed);
    if (saved.cursor > 0 && !saved.committed) setResumedCursor(saved.cursor);
  }, [hydrated, appliedResume, caseId, clinical]);

  /**
   * Phase 2 — persistance : chaque étape, décision, hypothèse et engagement est
   * sauvegardé au fil de l'eau pour permettre la reprise après un refresh.
   * Stop dès que le dossier est terminé : la session est nettoyée par le store.
   */
  useEffect(() => {
    if (!appliedResume || done.includes(caseId)) return;
    saveCaseSession({
      caseId,
      cursor,
      correct,
      asked,
      picked,
      hypothesis,
      confidence: confidence?.value ?? null,
      committed,
      updatedAt: Date.now(),
    });
  }, [
    appliedResume,
    done,
    caseId,
    cursor,
    correct,
    asked,
    picked,
    hypothesis,
    confidence,
    committed,
    saveCaseSession,
  ]);

  /** Historique des hypothèses engagées sur CE dossier, la plus récente d'abord. */
  const hypothesesForCase = useMemo(
    () => [...caseHypotheses].filter((entry) => entry.caseId === clinical?.id).reverse(),
    [caseHypotheses, clinical?.id],
  );

  /** Issue déclarée sur la dernière hypothèse de ce dossier — feedback de calibration. */
  const latestOutcome = hypothesesForCase.length > 0 ? (hypothesesForCase[0].outcome ?? null) : null;

  // Liens « Approfondir » du débrief : manifeste public (fiches) et catalogue
  // intégré (decks) — un dossier terminé doit ouvrir sur la révision.
  const relatedPathologies = (clinical?.related?.pathologySlugs ?? []).flatMap((slug) => {
    const entry = pathologyEntry(slug);
    return entry && entry.status === "available" ? [entry] : [];
  });
  const relatedDecks = (clinical?.related?.deckIds ?? []).flatMap((id) => {
    const deck = getBuiltinDeck(id);
    return deck ? [deck] : [];
  });

  /**
   * Dossier suivant à proposer en fin de parcours : premier dossier NON
   * terminé ET réellement accessible (gratuit, pack de la spécialité ou essai
   * en cours) de la même spécialité, sinon premier du catalogue.
   * Le dossier courant n'est jamais lui-même proposé ; si tout est terminé,
   * pas de bouton d'enchaînement — l'utilisateur retourne à la liste.
   * Sans ce filtre, « Enchaîner » pouvait envoyer sur un dossier verrouillé.
   */
  const nextCase = useMemo(() => {
    if (!clinical) return null;
    const trialActiveNow = isTrialActive(premiumTrial);
    const sameSpecialty = CLINICAL_CASES.filter(
      (candidate) => candidate.specialty === clinical.specialty && candidate.id !== clinical.id,
    );
    const pool = sameSpecialty.length > 0 ? sameSpecialty : CLINICAL_CASES;
    const accessible = pool.filter(
      (candidate) => hasClinicalAccess(candidate, entitlements) || trialActiveNow,
    );
    return accessible.find((candidate) => !done.includes(candidate.id)) ?? null;
  }, [clinical, done, entitlements, premiumTrial]);

  // Mesure : ouvrir un dossier clinique (aperçu gratuit ou complet) est un
  // acte d'activation. Émis avant le retour anticipé pour garder l'ordre des
  // hooks stable entre « cas introuvable » et « cas ouvert ».
  const trackedCaseId = clinical?.id ?? null;
  useEffect(() => {
    if (!trackedCaseId) return;
    track("first_content_viewed", { surface: "cas", item: trackedCaseId });
  }, [trackedCaseId]);

  if (!clinical) {
    return (
      <Shell>
        <Page>
          <p className="text-sm text-muted">{t("casDetail.notFound")}</p>
          <Link
            to="/cas"
            className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-sm)] text-sm text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="size-4" aria-hidden />
            {t("casDetail.backToList")}
          </Link>
        </Page>
      </Shell>
    );
  }

  const trialActive = isTrialActive(premiumTrial);
  const open = hasClinicalAccess(clinical, entitlements) || trialActive;
  // Même résolution que le pack qui débloque réellement le cas.
  const premiumSpecialty = specialtyId(clinical.specialty);
  const previewLimit = Math.min(3, clinical.steps.length);
  const previewFinished = !open && cursor >= previewLimit;
  const step = clinical.steps[cursor];
  const finished = cursor >= clinical.steps.length;

  /** Phase 2 — engagement : archiver l'hypothèse (si écrite) PUIS révéler. */
  const commitHypothesis = () => {
    const text = hypothesis.trim();
    if (text) {
      recordCaseHypothesis({
        caseId: clinical.id,
        hypothesis: text,
        confidence: confidence?.value ?? null,
      });
    }
    setCommitted(true);
  };

  return (
    <Shell title={clinical.title}>
      <Page className="mx-auto max-w-lg">
        <Link
          to="/cas"
          className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-sm)] text-sm text-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {t("cas.title")}
        </Link>
        <p className="mt-4 text-xs font-medium uppercase tracking-[0.16em] text-muted">
          {clinical.specialty}
        </p>
        <h1 className="mt-1 font-display text-3xl font-medium tracking-tight">{clinical.title}</h1>
        <p className="mt-2 text-sm text-muted">
          {t("casDetail.patientLine", {
            sex: clinical.patient.sex === "F" ? t("casDetail.sex.female") : t("casDetail.sex.male"),
            age: clinical.patient.age,
            context: clinical.patient.context,
          })}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-subtle">
          <span className="font-mono tabular-nums">
            {t("casDetail.duration", { count: caseDurationMinutes(clinical) })}
          </span>
          <span aria-hidden>·</span>
          <span>{t("casDetail.steps", { count: clinical.steps.length })}</span>
          <span aria-hidden>·</span>
          <span>{t("casDetail.decisions", { count: qCount })}</span>
        </p>

        {!open ? (
          <div className="mt-5 flex items-center gap-2 rounded-[var(--radius-lg)] bg-primary-soft px-4 py-3 text-sm">
            <Sparkles className="size-4 shrink-0 text-primary" />
            {t("casDetail.preview", { count: previewLimit })}
          </div>
        ) : trialActive ? (
          <div className="mt-5 flex items-center gap-2 rounded-[var(--radius-lg)] bg-primary-soft px-4 py-3 text-sm">
            <Sparkles className="size-4 shrink-0 text-primary" />
            {t("casDetail.trial", { count: trialRemainingDays(premiumTrial) })}
          </div>
        ) : null}

        {resumedCursor !== null && !finished && !previewFinished ? (
          <p
            data-case-resume
            className="mt-3 flex items-center gap-2 text-xs text-muted"
          >
            <RotateCcw className="size-4 shrink-0" aria-hidden />
            {t("casDetail.resumed", {
              current: Math.min(cursor + 1, clinical.steps.length),
              total: clinical.steps.length,
            })}
          </p>
        ) : null}

        {previewFinished ? (
          <section className="mt-8 overflow-hidden rounded-[var(--radius-xl)] bg-card shadow-[var(--shadow-md)]">
            <div className="premium-hero p-5 text-primary-fg">
              <Lock className="size-6" aria-hidden />
              <p className="mt-3 text-xs font-semibold uppercase tracking-[0.16em] opacity-70">
                {t("casDetail.previewLock.kicker")}
              </p>
              <h2 className="mt-1 font-display text-2xl font-medium tracking-tight">
                {t("casDetail.previewLock.title")}
              </h2>
              <p className="mt-2 text-sm leading-relaxed opacity-80">
                {t("casDetail.previewLock.body")}
              </p>
            </div>
            <div className="p-5">
              <ul className="space-y-2 text-sm text-muted">
                <li>{t("casDetail.previewLock.benefit1")}</li>
                <li>{t("casDetail.previewLock.benefit2")}</li>
                <li>{t("casDetail.previewLock.benefit3")}</li>
                <li>{t("casDetail.previewLock.benefit4")}</li>
              </ul>
              <Link
                to="/pro"
                search={{ ...(premiumSpecialty ? { specialty: premiumSpecialty } : {}) }}
                className={buttonVariants({ size: "lg", className: "mt-5 w-full" })}
              >
                {premiumSpecialty
                  ? t("casDetail.previewLock.unlockSpecialty", {
                      price: formatPrice(PRICES_MGA.specialty, "MGA"),
                    })
                  : t("casDetail.previewLock.offers")}
                <ArrowRight className="size-4" />
              </Link>
              <p className="mt-2 text-center text-xs text-muted">
                {t("casDetail.previewLock.subscription")}
              </p>
              <Link
                to="/cas"
                className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-[var(--radius-sm)] text-sm text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t("casDetail.previewLock.tryAnother")}
              </Link>
            </div>
          </section>
        ) : finished && !committed ? (
          <section
            data-case-prediction
            className="mt-8 rounded-[var(--radius-xl)] bg-card p-5 shadow-[var(--shadow-border)]"
          >
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">
              {t("casDetail.prediction.kicker")}
            </p>
            <h2 className="mt-2 font-display text-2xl font-medium tracking-tight">
              {t("casDetail.prediction.title")}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              {t("casDetail.prediction.body")}
            </p>
            <textarea
              id="case-hypothesis"
              value={hypothesis}
              onChange={(event) => setHypothesis(event.target.value)}
              rows={3}
              placeholder={t("casDetail.prediction.placeholder")}
              aria-label={t("casDetail.prediction.aria")}
              className="mt-4 w-full resize-none rounded-[var(--radius-lg)] border-none bg-surface px-4 py-3 text-sm leading-relaxed text-fg shadow-[var(--shadow-border)] outline-none focus:ring-1 focus:ring-primary/40"
            />
            <div className="mt-3 flex gap-2">
              {CONFIDENCE.map((level) => {
                const active = confidence?.value === level.value;
                return (
                  <button
                    key={level.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setConfidence(level)}
                    className={cn(
                      "inline-flex min-h-11 flex-1 items-center justify-center rounded-[var(--radius-lg)] px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active ? "bg-primary-soft text-primary" : "bg-card text-fg hover:bg-surface",
                    )}
                  >
                    {t(level.labelKey)}
                  </button>
                );
              })}
            </div>
            <Button className="mt-5 w-full" onClick={commitHypothesis}>
              {t("casDetail.prediction.reveal")}
              <ArrowRight className="size-4" />
            </Button>
            <button
              type="button"
              onClick={() => setCommitted(true)}
              className="mt-3 flex min-h-11 w-full items-center justify-center text-center text-sm text-muted hover:text-fg"
            >
              {t("casDetail.prediction.skip")}
            </button>
          </section>
        ) : finished ? (
          <div className="mt-8">
            <p className="text-sm text-muted">
              {t("casDetail.decisionsCorrect", { correct: progress.correct, total: qCount })}
            </p>
            <h2 className="mt-4 font-display text-xl font-medium">{t("comp.diagnosis")}</h2>
            <p className="mt-2 text-sm leading-relaxed">{clinical.diagnosis}</p>
            <h2 className="mt-6 font-display text-xl font-medium">{t("comp.management")}</h2>
            <p className="mt-2 text-sm leading-relaxed">{clinical.management}</p>
            {clinical.pitfall ? (
              <div
                data-case-pitfall
                className="mt-4 rounded-[var(--radius-lg)] bg-warn/10 p-4 ring-1 ring-warn/35"
              >
                <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-warn">
                  <AlertTriangle className="size-4 shrink-0" aria-hidden />
                  {t("casDetail.pitfall")}
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-fg">{clinical.pitfall}</p>
              </div>
            ) : null}
            {clinical.keyTakeaway ? (
              <div
                data-case-takeaway
                className="mt-3 rounded-[var(--radius-lg)] bg-primary-soft p-4"
              >
                <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-primary">
                  <Lightbulb className="size-4 shrink-0" aria-hidden />
                  {t("casDetail.keyTakeaway")}
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-fg">{clinical.keyTakeaway}</p>
              </div>
            ) : null}
            {hypothesis.trim() ? (
              <p data-case-hypothesis-recap className="mt-3 text-xs leading-relaxed text-muted">
                {t("casDetail.hypothesisRecap", {
                  text: hypothesis.trim(),
                  confidence: confidence ? t(confidence.labelKey) : "",
                })}
              </p>
            ) : null}
            {hypothesesForCase.length > 0 ? (
              <div
                data-case-hypotheses
                className="mt-3 rounded-[var(--radius-lg)] bg-card p-4 shadow-[var(--shadow-border)]"
              >
                <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted">
                  <History className="size-4 shrink-0" aria-hidden />
                  {t("casDetail.hypotheses.title")}
                </p>
                <ul className="mt-2 space-y-1.5">
                  {hypothesesForCase.map((entry, index) => (
                    <li
                      key={`${entry.createdAt}-${index}`}
                      className="text-xs leading-relaxed text-muted"
                    >
                      « {entry.hypothesis} »
                      {entry.confidence
                        ? ` · ${t(CONFIDENCE_LABEL_KEY[entry.confidence] ?? "cas.calibration.hesitant")}`
                        : ""}
                      {entry.outcome ? ` · ${t(OUTCOME_LABEL_KEY[entry.outcome])}` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {hypothesesForCase.length > 0 ? (
              <div
                data-case-assessment
                className="mt-3 rounded-[var(--radius-lg)] bg-card p-4 shadow-[var(--shadow-border)]"
              >
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">
                  {t("casDetail.assessment.title")}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {OUTCOMES.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={latestOutcome === option.value}
                      onClick={() => assessCaseHypothesis(clinical.id, option.value)}
                      className={cn(
                        "inline-flex min-h-11 items-center rounded-[var(--radius-md)] px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        latestOutcome === option.value
                          ? "bg-primary-soft text-primary"
                          : "bg-surface text-fg hover:bg-card",
                      )}
                    >
                      {t(option.labelKey)}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  {t("casDetail.assessment.note")}
                </p>
              </div>
            ) : null}
            <MedicalSources sources={clinical.sources} />
            <ReportContentError
              target={{
                contentType: "clinical_case",
                contentId: clinical.id,
                label: t("casDetail.reportLabel", { title: clinical.title }),
              }}
              className="mt-3 w-full"
            />
            {relatedPathologies.length > 0 || relatedDecks.length > 0 ? (
              <section data-case-related className="mt-6">
                <h2 className="text-xs font-medium uppercase tracking-[0.16em] text-muted">
                  {t("casDetail.related.title")}
                </h2>
                <ul className="mt-3 space-y-2">
                  {relatedPathologies.map((entry) => (
                    <li key={entry.slug}>
                      <Link
                        to="/pathologie/$slug"
                        params={{ slug: entry.slug }}
                        className="flex items-center gap-3 rounded-[var(--radius-lg)] bg-card px-4 py-3 shadow-[var(--shadow-border)] transition-colors hover:bg-surface"
                      >
                        <FileText className="size-4 shrink-0 text-accent" aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs uppercase tracking-[0.12em] text-subtle">
                            {t("casDetail.related.sheet")}
                          </span>
                          <span className="mt-0.5 block truncate text-sm font-medium text-fg">
                            {entry.title}
                          </span>
                        </span>
                        <ArrowRight className="size-4 shrink-0 text-muted" aria-hidden />
                      </Link>
                    </li>
                  ))}
                  {relatedDecks.map((deck) => (
                    <li key={deck.id}>
                      <Link
                        to="/parcours/$deckId"
                        params={{ deckId: deck.id }}
                        className="flex items-center gap-3 rounded-[var(--radius-lg)] bg-card px-4 py-3 shadow-[var(--shadow-border)] transition-colors hover:bg-surface"
                      >
                        <BookOpen className="size-4 shrink-0 text-accent" aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs uppercase tracking-[0.12em] text-subtle">
                            {t("casDetail.related.deck")}
                          </span>
                          <span className="mt-0.5 block truncate text-sm font-medium text-fg">
                            {deck.title}
                          </span>
                        </span>
                        <ArrowRight className="size-4 shrink-0 text-muted" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            <Button
              className="mt-6 w-full"
              onClick={() => {
                completeCase(clinical.id, caseXp(progress.correct, qCount));
                void navigate({ to: "/cas" });
              }}
            >
              {t("casDetail.save")}
            </Button>
            {nextCase ? (
              <Button
                variant="secondary"
                className="mt-3 w-full"
                onClick={() => {
                  completeCase(clinical.id, caseXp(progress.correct, qCount));
                  void navigate({
                    to: "/cas/$caseId",
                    params: { caseId: nextCase.id },
                  });
                }}
              >
                {t("casDetail.saveNext", { title: nextCase.title })}
                <ArrowRight className="size-4" />
              </Button>
            ) : null}
            {done.includes(clinical.id) ? (
              <p className="mt-2 text-center text-xs leading-relaxed text-muted">
                {t("casDetail.alreadyDone")}
              </p>
            ) : null}
          </div>
        ) : step?.kind === "reveal" ? (
          <div className="mt-8 rounded-[var(--radius-xl)] bg-card p-5 shadow-[var(--shadow-border)]">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">
              {step.title}
            </p>
            <p className="mt-3 text-sm leading-relaxed">{step.body}</p>
            <Button className="mt-5 w-full" onClick={() => setCursor((c) => c + 1)}>
              {t("casDetail.continue")}
            </Button>
          </div>
        ) : step?.kind === "question" ? (
          <div className="mt-8">
            <p className="font-display text-xl font-medium leading-snug">{step.prompt}</p>
            <ul className="mt-4 space-y-2">
              {step.choices.map((choice, i) => {
                const revealed = picked !== null;
                const isCorrect = i === step.correct;
                const isPicked = i === picked;
                return (
                  <li key={i}>
                    <button
                      type="button"
                      onClick={() => {
                        if (picked !== null) return;
                        setPicked(i);
                        setAsked((n) => n + 1);
                        if (i === step.correct) setCorrect((n) => n + 1);
                      }}
                      className={cn(
                        "flex min-h-14 w-full items-start gap-3 rounded-[var(--radius-lg)] px-4 py-3 text-left text-sm shadow-[var(--shadow-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        !revealed && "bg-card hover:bg-surface",
                        revealed && isCorrect && "bg-primary-soft",
                        revealed && isPicked && !isCorrect && "bg-danger/15",
                        revealed && !isCorrect && !isPicked && "bg-card opacity-60",
                      )}
                    >
                      <span className="font-mono text-xs text-muted">
                        {String.fromCharCode(65 + i)}
                      </span>
                      <span className="flex-1">{choice}</span>
                      {revealed && isCorrect ? <Check className="size-4 text-primary" /> : null}
                      {revealed && isPicked && !isCorrect ? (
                        <X className="size-4 text-danger" />
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
            {picked !== null ? (
              <div className="mt-4 rounded-[var(--radius-lg)] bg-card p-4 shadow-[var(--shadow-border)]">
                {/*
                  Justesse annoncée en toutes lettres : la couleur et l'icône ne
                  sont pas des informations accessibles. Pas de clé i18n dédiée
                  (« Juste » n'existe pas ; `demarche.cards.again` = « À revoir »
                  n'est pas branchée sur les routes), donc libellés locaux,
                  identiques à ceux de la démarche.
                */}
                <p
                  aria-live="polite"
                  data-case-verdict
                  className="text-xs font-semibold uppercase tracking-[0.14em] text-subtle"
                >
                  {picked === step.correct
                    ? t("casDetail.verdict.correct")
                    : t("casDetail.verdict.again")}
                </p>
                <p className="mt-1.5 text-sm leading-relaxed">{step.explanation}</p>
                <ReportContentError
                  target={{
                    contentType: "clinical_case",
                    contentId: `${clinical.id}:step-${cursor + 1}`,
                    label: step.prompt,
                  }}
                  className="mt-2 w-full"
                />
                <Button
                  className="mt-4 w-full"
                  onClick={() => {
                    setPicked(null);
                    setCursor((c) => c + 1);
                  }}
                >
                  {t("casDetail.continue")}
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
        <p className="mt-6 text-center font-mono text-xs tabular-nums text-subtle">
          {Math.min(cursor + 1, clinical.steps.length)}/{clinical.steps.length}
          {progress.asked ? ` · ${progress.correct}/${progress.asked}` : ""}
        </p>

        <div className="mt-8">
          <OptimusAnalysisPanel
            context={{
              title: clinical.title,
              specialty: clinical.specialty,
              studyYear: clinical.studyYear,
              difficulty: clinical.difficulty,
              summary: clinical.summary,
              patient: clinical.patient,
              revealedSteps: clinical.steps
                .slice(0, cursor + 1)
                .filter((s) => s.kind === "reveal")
                .map((s) => ({ title: s.title, body: s.body })) as any,
              correct: progress.correct,
              asked: progress.asked,
            }}
          />
        </div>
      </Page>
    </Shell>
  );
}

/** Spécialité Premium à proposer — même résolution que l'accès réel (pack). */
function specialtyId(specialty: string): PremiumSpecialtyId | null {
  return premiumSpecialtyIdFor(specialty);
}

function hasClinicalAccess(
  clinical: ClinicalCase,
  entitlements: ReturnType<typeof useOptimus.getState>["entitlements"],
): boolean {
  return (
    clinical.access === "free" ||
    hasEntitlement("OPTIMUS_PRO", entitlements) ||
    hasEntitlement(specialtyPackProduct(clinical.specialty), entitlements)
  );
}
