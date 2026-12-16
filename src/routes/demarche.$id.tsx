import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, BookOpen, Check, CheckCircle2, Lock, RotateCcw, X } from "lucide-react";
import { Page, Shell } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Progress } from "@/components/ui/progress";
import { getDiagnostic, useCatalog, useCatalogVersion } from "@/content/catalog";
import diagnosticTopics from "@/content/data/diagnostic-topics.json";
import { hasPathologyContent } from "@/lib/pathologies/manifest";
import { PRICES_MGA, formatPrice } from "@/content/pricing";
import { loadDemarcheContent } from "@/lib/demarches/catalog";
import {
  clearDemarcheProgress,
  parseDemarcheProgress,
  readDemarcheProgressRaw,
  writeDemarcheProgress,
} from "@/lib/demarches/progress";
import type { DemarcheContent } from "@/core/demarche";
import { fetchWithAuth } from "@/lib/auth/session";
import { FlashcardsView } from "@/components/demarche/flashcards-view";
import { FicheView } from "@/components/demarche/fiche-view";
import { MindmapView } from "@/components/demarche/mindmap-view";
import { QcmStepRail, PlanRail, PlanStrip } from "@/components/demarche/plan-nav";
import {
  isDemarcheView,
  viewPanelId,
  ViewTabs,
  type DemarcheView,
} from "@/components/demarche/view-tabs";
import { specialtyPackProduct } from "@/lib/library/content-index";
import { hasEntitlement, useOptimus } from "@/state/store";
import { premiumSpecialtyIdFor, type PremiumSpecialtyId } from "@/content/purchase-order";
import { isTrialActive, trialRemainingDays } from "@/lib/premium-trial";
import { cn } from "@/lib/utils";
import { useI18n } from "@/i18n";

export const Route = createFileRoute("/demarche/$id")({
  component: DemarchePage,
  validateSearch: (search: Record<string, unknown>): { vue?: DemarcheView } => ({
    vue: isDemarcheView(search.vue) ? search.vue : undefined,
  }),
});

function DemarchePage() {
  const { t } = useI18n();
  // Re-render dès que le catalogue distant arrive (accès direct à l'URL).
  useCatalogVersion();
  const { id } = Route.useParams();
  const { vue } = Route.useSearch();
  const catalog = useCatalog();
  const dx = getDiagnostic(id);
  // Fusion MS-12 : chaque chapitre pointe vers sa fiche de nosographie
  // (programme officiel) quand elle existe.
  const ficheTopic = diagnosticTopics.find((topic) => topic.routeId === id);
  const ficheSlug = ficheTopic?.programmeItemId;
  const ficheItemNumber = ficheTopic?.programmeItemN;
  // Fiche enrichie : actif statique public chargé à la demande (migration du
  // 2026-11-08 — le contenu ne vit plus dans le bundle client ni serveur).
  const [enriched, setEnriched] = useState<DemarcheContent | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    void loadDemarcheContent(id).then((content) => {
      if (!cancelled) setEnriched(content);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);
  const navigate = useNavigate();
  const complete = useOptimus((s) => s.completeDiagnostic);
  const entitlements = useOptimus((s) => s.entitlements);
  const premiumTrial = useOptimus((s) => s.premiumTrial);
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [correct, setCorrect] = useState(0);
  // Pentest P2 — étapes premium sanitisées : la clé de correction vient du
  // serveur (POST /api/quiz/answer) APRÈS le choix, jamais avant.
  const [stepAnswer, setStepAnswer] = useState<{
    correctIndex: number;
    explanation: string;
  } | null>(null);
  const [stepCheck, setStepCheck] = useState<"idle" | "checking" | "error">("idle");
  const pendingStepChoice = useRef<number | null>(null);

  /**
   * Reprise légère d'une démarche en cours.
   *
   * Pourquoi `sessionStorage` et pas une nouvelle clé du store persisté ?
   * La progression ne concerne que l'onglet courant : elle doit survivre à un
   * refresh, pas à la fermeture du navigateur ni être synchronisée. Une clé
   * `optimus.demarche.<id>` évite donc toute migration de store et tout
   * conflit avec les sauvegardes existantes (cas cliniques, decks…).
   * La logique de lecture/sérialisation est pure et testée
   * (`src/lib/demarches/progress.ts`).
   */
  const totalSteps = dx?.steps?.length ?? 0;
  const [resumeTried, setResumeTried] = useState(false);
  const [resumed, setResumed] = useState(false);

  // Restauration au montage (une seule fois, dès que la démarche est connue).
  useEffect(() => {
    if (resumeTried || totalSteps === 0) return;
    setResumeTried(true);
    const saved = parseDemarcheProgress(readDemarcheProgressRaw(id), totalSteps);
    if (!saved) return;
    setStep(saved.step);
    setCorrect(saved.correct);
    setResumed(true);
  }, [resumeTried, totalSteps, id]);

  // Persistance à chaque changement d'étape ; la clé disparaît à la fin.
  useEffect(() => {
    if (!resumeTried || totalSteps === 0) return;
    if (step >= totalSteps) {
      clearDemarcheProgress(id);
      return;
    }
    writeDemarcheProgress(id, { step, correct });
  }, [resumeTried, totalSteps, id, step, correct]);

  useEffect(() => {
    setStepAnswer(null);
    setStepCheck("idle");
    pendingStepChoice.current = null;
  }, [step]);

  // Pentest §15 : la projection publique d'une démarche n'a PAS de `steps` —
  // les étapes complètes n'arrivent qu'avec le catalogue premium sous jeton
  // (complétion `loadPremiumCatalogs`, après l'index public). Sans ce garde,
  // l'arrivée de l'index public (ou un échec du jeton : 401, 429, garde
  // indisponible) levait sur `dx.steps.length` et l'écran d'erreur global
  // (« Impossible d'afficher cet écran ») remplaçait la page.
  if (!dx || !Array.isArray(dx.steps)) {
    // Le catalogue est chargé en parallèle en développement comme en
    // production : tant que l'index public OU la complétion premium n'a pas
    // abouti, on montre un squelette plutôt qu'un faux « introuvable » qui
    // clignote au premier rendu.
    if (!catalog.ready || !catalog.premiumSettled) {
      return (
        <Shell title="Démarche">
          <Page className="mx-auto max-w-[84rem]">
            <div className="animate-pulse space-y-4" aria-busy="true" aria-live="polite">
              <p className="sr-only">Chargement de la démarche…</p>
              <div className="h-4 w-40 rounded bg-secondary" />
              <div className="h-9 w-2/3 max-w-md rounded bg-secondary" />
              <div className="h-4 w-full max-w-lg rounded bg-secondary" />
              <div className="mt-8 h-64 w-full rounded-[var(--radius-xl)] bg-secondary/70" />
            </div>
          </Page>
        </Shell>
      );
    }
    if (!dx) {
      return (
        <Shell>
          <Page>
            <p className="text-sm text-muted">Démarche introuvable.</p>
            <Link to="/demarche" className="mt-3 inline-block text-sm text-primary">
              Revenir au catalogue
            </Link>
          </Page>
        </Shell>
      );
    }
    return (
      <Shell>
        <Page>
          <p className="text-sm text-muted">
            Le contenu de cette démarche n'a pas pu être chargé (session expirée ou limite
            d'essai atteinte).
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={() => window.location.reload()}>
              <RotateCcw className="size-4" aria-hidden />
              Réessayer
            </Button>
            <Link to="/demarche" className={buttonVariants({ variant: "secondary" })}>
              Revenir au catalogue
            </Link>
          </div>
        </Page>
      </Shell>
    );
  }

  const view: DemarcheView = enriched && vue ? vue : "demarche";
  const trialActive = isTrialActive(premiumTrial);
  const open =
    hasEntitlement("OPTIMUS_PRO", entitlements) ||
    hasEntitlement(specialtyPackProduct(dx.specialty), entitlements) ||
    trialActive;
  // Même résolution que le pack qui débloque réellement la démarche.
  const premiumSpecialty = diagnosticSpecialty(dx.specialty);
  const current = dx.steps[step];
  const done = step >= dx.steps.length;
  /** Vues d'exploration : conteneur large (elles ont leur propre rail latéral). */
  const wide = view === "flashcards" || view === "mindmap";
  const showPlanRail = !wide;

  function goToView(next: DemarcheView) {
    void navigate({ to: "/demarche/$id", params: { id }, search: { vue: next } });
  }

  function retryStep() {
    const i = pendingStepChoice.current;
    if (i === null || !current) return;
    pendingStepChoice.current = null;
    void chooseStep(i);
  }

  async function chooseStep(i: number) {
    // Narrowing local : TS ne propage pas le garde `if (!dx)` dans cette closure.
    const diagnostic = dx;
    if (!diagnostic || !current) return;
    if (current.correct !== undefined) {
      // Projection non sanitisée (aperçu/essai sans sanitisation) : chemin local.
      setPicked(i);
      if (i === current.correct) setCorrect((n) => n + 1);
      return;
    }
    // Pentest P2 — étape premium sanitisée : le serveur corrige.
    setPicked(i);
    setStepCheck("checking");
    try {
      const response = await fetchWithAuth("/api/quiz/answer", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          family: "diagnostics",
          itemId: diagnostic.id,
          questionId: current.id,
          choice: i,
        }),
      });
      if (!response.ok) throw new Error(`http_${response.status}`);
      const data = (await response.json()) as {
        correctIndex?: unknown;
        explanation?: unknown;
      };
      if (typeof data.correctIndex !== "number") throw new Error("bad_payload");
      setStepAnswer({
        correctIndex: data.correctIndex,
        explanation: typeof data.explanation === "string" ? data.explanation : "",
      });
      setStepCheck("idle");
      if (i === data.correctIndex) setCorrect((n) => n + 1);
    } catch {
      // Échec réseau/serveur : ni faux ni juste, l'utilisateur peut réessayer.
      setStepCheck("error");
      pendingStepChoice.current = i;
      setPicked(null);
    }
  }

  return (
    <Shell title="Démarche" wide={wide}>
      <Page className={cn("mx-auto", wide ? "max-w-[88rem]" : "max-w-[84rem]")}>
        <div
          className={cn(
            !wide &&
              "xl:grid xl:grid-cols-[minmax(0,68ch)_17rem] xl:items-start xl:justify-center xl:gap-10",
          )}
        >
          <div
            className={cn(
              "min-w-0",
              // Sous 1280 px, une seule colonne : on centre la largeur de
              // lecture au lieu de laisser la fiche collée à gauche.
              !wide && "mx-auto w-full max-w-[68ch] xl:mx-0 xl:max-w-none",
            )}
          >
            {/* ── En-tête du chapitre ─────────────────────────────────── */}
            <div className={cn(wide && "mx-auto w-full max-w-[68ch]")}>
              <Link
                to="/demarche"
                className="inline-flex items-center gap-2 text-sm text-muted transition-colors hover:text-fg"
              >
                <ArrowLeft className="size-4" aria-hidden />
                Orientation diagnostique
              </Link>

              <p className="mt-5 text-xs font-semibold uppercase tracking-[0.16em] text-accent">
                {dx.specialty}
              </p>
              <h1 className="mt-1.5 font-display text-3xl font-medium leading-[1.08] tracking-tight sm:text-4xl">
                {dx.title}
              </h1>
              <p className="mt-2.5 max-w-[62ch] text-sm leading-relaxed text-muted">
                {dx.vignette}
              </p>

              <dl className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-subtle">
                <div className="flex items-center gap-1.5">
                  <dt className="sr-only">Étapes de décision</dt>
                  <dd>{dx.steps.length} étapes de décision</dd>
                </div>
                {enriched ? (
                  <>
                    <span aria-hidden className="text-border-strong">
                      ·
                    </span>
                    <div className="flex items-center gap-1.5">
                      <dt className="sr-only">Format de révision</dt>
                      <dd>Fiche · cartes · carte mentale</dd>
                    </div>
                  </>
                ) : null}
              </dl>

              {ficheSlug && hasPathologyContent(ficheSlug) ? (
                <Link
                  to="/pathologie/$slug"
                  params={{ slug: ficheSlug }}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1 text-[12px] font-medium text-primary transition-colors hover:bg-primary/15"
                >
                  <BookOpen className="size-3.5" aria-hidden />
                  Fiche nosographie · item {ficheItemNumber}
                </Link>
              ) : null}

              {enriched ? (
                <div className="mt-5">
                  <ViewTabs value={view} onChange={goToView} />
                </div>
              ) : null}
            </div>

            {/* ── Bandeau du plan (mobile / tablette) ─────────────────── */}
            {enriched && view === "fiche" ? (
              <div className="mt-4 xl:hidden">
                <PlanStrip sections={enriched.sections} />
              </div>
            ) : null}

            {/* ── Vue QCM ─────────────────────────────────────────────── */}
            <div
              data-demarche-view={view}
              id={viewPanelId("demarche")}
              {...(view === "demarche"
                ? { role: "region" as const, "aria-label": t("demarche.tab.qcm") }
                : { hidden: true })}
            >
              {view === "demarche" ? (
                <>
                  <Progress
                    className="mt-6"
                    value={(Math.min(step, dx.steps.length) / dx.steps.length) * 100}
                  />

                  {!open ? (
                    <p className="mt-3 text-xs font-medium text-primary">
                      Aperçu Premium · première décision offerte
                    </p>
                  ) : trialActive ? (
                    <p className="mt-3 text-xs font-medium text-primary">
                      Essai Premium · {trialRemainingDays(premiumTrial)} jour
                      {trialRemainingDays(premiumTrial) > 1 ? "s" : ""} restants — démarche
                      complète ouverte
                    </p>
                  ) : null}

                  {resumed && !done && open ? (
                    <p
                      data-demarche-resume
                      className="mt-3 flex items-center gap-2 text-xs text-muted"
                    >
                      <RotateCcw className="size-4 shrink-0" aria-hidden />
                      Reprise — étape {Math.min(step + 1, dx.steps.length)}/{dx.steps.length}
                    </p>
                  ) : null}

                  {!open && step >= 1 ? (
                    <LockedPanel
                      title={`Maîtrisez les ${dx.steps.length} étapes`}
                      body="Interrogatoire, examen, syndrome, hypothèses, examens, interprétation, diagnostic et prise en charge — avec correction à chaque décision."
                      premiumSpecialty={premiumSpecialty}
                    />
                  ) : done ? (
                    <div className="mt-6 rounded-[var(--radius-xl)] border border-border bg-card p-6 shadow-[var(--shadow-soft)] sm:p-8">
                      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-primary">
                        <CheckCircle2 className="size-4" aria-hidden />
                        Démarche terminée
                      </p>
                      <p className="mt-3 font-mono text-3xl tabular-nums text-fg">
                        {correct}
                        <span className="text-muted">/{dx.steps.length}</span>
                      </p>
                      <p className="mt-1 text-sm text-muted">étapes justifiées correctement</p>
                      <h2 className="mt-6 font-display text-xl font-medium">Synthèse</h2>
                      <p className="mt-2 text-sm leading-[1.7] text-muted">{dx.synthesis}</p>
                      <Button
                        className="mt-6 w-full sm:w-auto"
                        onClick={() => {
                          complete(dx.id, 50 + correct * 8);
                          void navigate({ to: "/demarche" });
                        }}
                      >
                        Enregistrer et revenir au catalogue
                      </Button>
                    </div>
                  ) : current ? (
                    <div className="mt-5 rounded-[var(--radius-xl)] border border-border bg-card p-5 shadow-[var(--shadow-soft)] sm:p-7">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent">
                          {current.title}
                        </p>
                        <p className="font-mono text-xs tabular-nums text-subtle">
                          Étape {Math.min(step + 1, dx.steps.length)} / {dx.steps.length}
                        </p>
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-muted">{current.lead}</p>
                      <p className="mt-5 font-display text-xl font-medium leading-snug text-fg sm:text-2xl">
                        {current.prompt}
                      </p>
                      <ul className="mt-5 space-y-2">
                        {current.choices.map((choice, i) => {
                          const revealed = picked !== null && stepCheck === "idle";
                          const effectiveCorrect =
                            current.correct !== undefined
                              ? current.correct
                              : stepAnswer?.correctIndex;
                          const isCorrect = i === effectiveCorrect;
                          const isPicked = i === picked;
                          return (
                            <li key={i}>
                              <button
                                type="button"
                                disabled={revealed || stepCheck !== "idle"}
                                onClick={() => {
                                  if (picked !== null || stepCheck !== "idle") return;
                                  void chooseStep(i);
                                }}
                                className={cn(
                                  "flex min-h-14 w-full items-start gap-3 rounded-[var(--radius-lg)] border px-4 py-3 text-left text-sm leading-snug transition-colors",
                                  !revealed &&
                                    "border-border bg-card hover:border-border-strong hover:bg-surface",
                                  revealed && isCorrect && "border-primary/40 bg-primary-soft",
                                  revealed && isPicked && !isCorrect && "border-danger/40 bg-danger/10",
                                  revealed && !isCorrect && !isPicked && "border-border bg-card opacity-60",
                                )}
                              >
                                <span
                                  className={cn(
                                    "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border font-mono text-xs",
                                    revealed && isCorrect
                                      ? "border-primary bg-primary text-primary-fg"
                                      : "border-border text-muted",
                                  )}
                                >
                                  {String.fromCharCode(65 + i)}
                                </span>
                                <span className="flex-1">{choice}</span>
                                {revealed && isCorrect ? (
                                  <Check className="size-4 shrink-0 text-primary" aria-hidden />
                                ) : null}
                                {revealed && isPicked && !isCorrect ? (
                                  <X className="size-4 shrink-0 text-danger" aria-hidden />
                                ) : null}
                              </button>
                            </li>
                          );
                        })}
                      </ul>

                      <div aria-live="polite">
                        {stepCheck === "checking" ? (
                          <div className="mt-4 rounded-[var(--radius-lg)] bg-surface-2 p-4">
                            <p className="text-sm font-medium text-muted">
                              Vérification de la décision…
                            </p>
                          </div>
                        ) : null}
                        {stepCheck === "error" ? (
                          <div className="mt-4 rounded-[var(--radius-lg)] bg-danger/10 p-4 ring-1 ring-danger/25">
                            <p className="text-sm font-medium text-danger">
                              Impossible de vérifier la décision (réseau ou session expirée).
                            </p>
                            <Button className="mt-4 w-full sm:w-auto" onClick={retryStep}>
                              Réessayer
                            </Button>
                          </div>
                        ) : null}
                        {picked !== null && stepCheck === "idle" ? (
                          <div
                            className={cn(
                              "mt-4 rounded-[var(--radius-lg)] border p-4",
                              current.correct !== undefined
                                ? picked === current.correct
                                  ? "border-primary/30 bg-primary-soft"
                                  : "border-danger/25 bg-danger/10"
                                : picked === stepAnswer?.correctIndex
                                  ? "border-primary/30 bg-primary-soft"
                                  : "border-danger/25 bg-danger/10",
                            )}
                          >
                            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-subtle">
                              {current.correct !== undefined
                                ? picked === current.correct
                                  ? "Juste"
                                  : "À revoir"
                                : picked === stepAnswer?.correctIndex
                                  ? "Juste"
                                  : "À revoir"}
                            </p>
                            <p className="mt-1.5 text-sm leading-relaxed text-fg">
                              {current.correct !== undefined
                                ? current.explanation
                                : stepAnswer?.explanation ?? ""}
                            </p>
                            <Button
                              className="mt-4 w-full sm:w-auto"
                              onClick={() => {
                                setPicked(null);
                                setStep((s) => s + 1);
                              }}
                            >
                              {step + 1 >= dx.steps.length ? "Voir la synthèse" : "Étape suivante"}
                              <ArrowRight className="size-4" aria-hidden />
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </>
              ) : null}
            </div>

            {/* ── Vue Fiche ────────────────────────────────────────────── */}
            {enriched && view === "fiche" ? (
              <div>
                <FicheView
                  content={enriched}
                  slug={enriched.diagnosticId}
                  variant="reading"
                  showToc={false}
                  showPlan
                />
              </div>
            ) : null}

            {/* `enriched` ne peut être défini que si le garde de contenu a servi
                la fiche (401 → undefined) : l'accès aux flashcards et à la carte
                mentale suit celui du contenu, pas les entitlements locales qui
                ignorent les accès accordés par le serveur (licence Supabase,
                compte admin). */}
            {enriched && view === "flashcards" ? (
              <FlashcardsView content={enriched} trackId={enriched.diagnosticId} />
            ) : null}

            {enriched && view === "mindmap" ? <MindmapView content={enriched} /> : null}
          </div>

          {/* ── Rail de droite (ordinateur) ─────────────────────────────── */}
          {showPlanRail ? (
            <aside className="hidden xl:sticky xl:top-6 xl:block xl:self-start">
              {enriched && view === "fiche" ? (
                <PlanRail sections={enriched.sections} redFlags={enriched.redFlags} />
              ) : (
                <QcmStepRail
                  steps={dx.steps.map((s) => ({ id: s.id, title: s.title }))}
                  current={Math.min(step, dx.steps.length)}
                  summary={dx.vignette}
                />
              )}
            </aside>
          ) : null}
        </div>
      </Page>
    </Shell>
  );
}

function LockedPanel({
  title,
  body,
  premiumSpecialty,
}: {
  title: string;
  body: string;
  premiumSpecialty: PremiumSpecialtyId | null;
}) {
  return (
    <section className="mx-auto mt-8 max-w-xl overflow-hidden rounded-[var(--radius-xl)] bg-card shadow-[var(--shadow-md)]">
      <div className="premium-hero p-5 text-primary-fg">
        <Lock className="size-6" />
        <h2 className="mt-3 font-display text-2xl font-medium">{title}</h2>
        <p className="mt-2 text-sm leading-relaxed opacity-80">{body}</p>
      </div>
      <div className="p-5">
        <Link
          to="/pro"
          search={{ ...(premiumSpecialty ? { specialty: premiumSpecialty } : {}) }}
          className={buttonVariants({ size: "lg", className: "w-full" })}
        >
          {premiumSpecialty
            ? `Débloquer cette spécialité · ${formatPrice(PRICES_MGA.specialty, "MGA")}`
            : "Voir les offres et les tarifs"}
          <ArrowRight className="size-4" />
        </Link>
        <p className="mt-2 text-center text-xs text-muted">
          Abonnement Trimestriel · tout le contenu Premium : bientôt disponible
        </p>
        <Link to="/demarche" className="mt-3 block text-center text-sm text-muted">
          Retour aux démarches
        </Link>
      </div>
    </section>
  );
}

/** Spécialité Premium à proposer — même résolution que l'accès réel (pack). */
function diagnosticSpecialty(specialty: string): PremiumSpecialtyId | null {
  return premiumSpecialtyIdFor(specialty);
}
