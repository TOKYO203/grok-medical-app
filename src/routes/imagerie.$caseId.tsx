import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, BookOpen, Check, RotateCcw, Trophy, X } from "lucide-react";
import { Page, Shell } from "@/components/shell";
import { MedicalImage } from "@/components/media/medical-image";
import { Button } from "@/components/ui/button";
import type { ImagingCase, ImagingHighlight } from "@/content/imagerie";

/**
 * UN SEUL REGISTRE DE CAS : le dossier `src/content/data/imagerie/` — le même
 * que `listImagingCases()` pour l'index. Le chargement reste PARESSEUX (import
 * dynamique) : la fiche n'embarque pas les cinq cas dans son bundle, mais un
 * cas ajouté au dossier est immédiatement atteignable (plus de lien mort).
 */
const IMAGING_CASE_MODULES = import.meta.glob<{ default: ImagingCase }>(
  "../content/data/imagerie/*.json",
);

const CASE_MODULE_PATH = (caseId: string) => `../content/data/imagerie/${caseId}.json`;

async function loadImagingCase(caseId: string): Promise<ImagingCase | null> {
  // Chemin direct (les identifiants sont les noms de fichier) : un seul import.
  const direct = IMAGING_CASE_MODULES[CASE_MODULE_PATH(caseId)];
  if (direct) {
    const mod = await direct();
    if (mod.default) return mod.default;
  }
  // Repli : parcours du catalogue par identifiant interne (fichier renommé).
  for (const [path, load] of Object.entries(IMAGING_CASE_MODULES)) {
    if (path === CASE_MODULE_PATH(caseId) || path.includes("_index")) continue;
    const mod = await load();
    if (mod.default?.id === caseId) return mod.default;
  }
  return null;
}

type CaseState =
  | { status: "loading" }
  | { status: "ok"; data: ImagingCase }
  | { status: "missing" };

export const Route = createFileRoute("/imagerie/$caseId")({
  component: ImagerieCasePage,
});

/** Zone surlignée sur l'image, en pourcentage (responsive). */
function HighlightOverlay({ highlight }: { highlight?: ImagingHighlight }) {
  if (!highlight) return null;
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full"
      aria-hidden="true"
    >
      <rect
        x={highlight.x}
        y={highlight.y}
        width={highlight.w}
        height={highlight.h}
        fill="none"
        stroke="#e0b354"
        strokeWidth="0.6"
        strokeDasharray="2 1.5"
      />
      {highlight.label ? (
        <g>
          <rect
            x={Math.max(0, highlight.x - 0.5)}
            y={Math.max(0, highlight.y - 4)}
            width={Math.min(100, highlight.label.length * 1.6)}
            height="3"
            fill="#e0b354"
            rx="0.5"
          />
          <text
            x={Math.max(0, highlight.x) + 0.3}
            y={Math.max(0, highlight.y - 1.7)}
            fill="#14180f"
            fontSize="2"
            fontWeight="600"
            fontFamily="system-ui, sans-serif"
          >
            {highlight.label}
          </text>
        </g>
      ) : null}
    </svg>
  );
}

function ImagerieCasePage() {
  const { caseId } = Route.useParams();
  const [state, setState] = useState<CaseState>({ status: "loading" });
  const [stepIndex, setStepIndex] = useState(0);
  const [answer, setAnswer] = useState<number | null>(null);
  const [validated, setValidated] = useState(false);
  const [results, setResults] = useState<boolean[]>([]);

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    setStepIndex(0);
    setAnswer(null);
    setValidated(false);
    setResults([]);

    void loadImagingCase(caseId)
      .then((found) => {
        if (cancelled) return;
        setState(found ? { status: "ok", data: found } : { status: "missing" });
      })
      .catch((error: unknown) => {
        console.error("[imagerie] cas illisible", error);
        if (!cancelled) setState({ status: "missing" });
      });

    return () => {
      cancelled = true;
    };
  }, [caseId]);

  if (state.status === "loading") {
    return (
      <Shell title="Imagerie">
        <Page className="mx-auto max-w-3xl">
          <div
            className="optimus-card h-40 animate-pulse p-5"
            aria-busy="true"
            data-imaging-case="loading"
          />
        </Page>
      </Shell>
    );
  }

  if (state.status === "missing") {
    return (
      <Shell title="Imagerie">
        <Page className="mx-auto max-w-3xl">
          <p className="text-sm text-muted" data-imaging-case="missing">
            Cas introuvable.
          </p>
          <Link to="/imagerie" className="mt-4 inline-block text-primary underline">
            Retour à la liste
          </Link>
        </Page>
      </Shell>
    );
  }

  const c = state.data;
  const done = stepIndex >= c.steps.length;
  const step = done ? null : c.steps[stepIndex];
  const isCorrect = step !== null && validated && answer === step.correctIndex;
  const isLast = stepIndex === c.steps.length - 1;
  const score = results.filter(Boolean).length;
  const total = c.steps.length;
  const scorePercent = Math.round((score / total) * 100);

  function handleValidate() {
    if (answer === null || step === null) return;
    setValidated(true);
    setResults((prev) => {
      const next = [...prev];
      next[stepIndex] = answer === step.correctIndex;
      return next;
    });
  }

  function handleNext() {
    if (!validated) return;
    if (isLast) {
      setStepIndex(c.steps.length);
    } else {
      setStepIndex(stepIndex + 1);
      setAnswer(null);
      setValidated(false);
    }
  }

  function handleRestart() {
    setStepIndex(0);
    setAnswer(null);
    setValidated(false);
    setResults([]);
  }

  const scoreMessage =
    scorePercent === 100
      ? "Parfait — lecture méthodique maîtrisée !"
      : scorePercent >= 75
        ? "Très bien — encore un ou deux points à consolider."
        : scorePercent >= 50
          ? "Correct — revois les étapes en rouge avant l'examen."
          : "À retravailler — refais le cas en te concentrant sur la méthode ABCDE.";

  return (
    <Shell title="Imagerie">
      <Page className="mx-auto max-w-3xl">
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted">
          <Link to="/imagerie" className="inline-flex items-center gap-1 hover:text-primary">
            <ArrowLeft className="size-4" aria-hidden /> Tous les cas
          </Link>
          <span aria-hidden="true">·</span>
          <span className="font-medium text-fg">{c.title}</span>
          <span className="ml-auto">
            <button
              type="button"
              onClick={handleRestart}
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-secondary px-3 py-1.5 text-xs font-medium transition-colors hover:bg-primary-soft"
            >
              <RotateCcw className="size-3.5" aria-hidden />
              Recommencer
            </button>
          </span>
        </div>

        <div className="mb-4 rounded-[var(--radius-md)] bg-card p-3 shadow-[var(--shadow-border)]">
          <div className="flex items-center gap-2">
            <div className="flex flex-1 items-center gap-1.5">
              {c.steps.map((s, i) => {
                const r = results[i];
                const isCurrent = i === stepIndex && !done;
                return (
                  <div key={i} className="flex flex-1 items-center gap-1.5">
                    <div
                      title={`${s.step} — ${s.letter}`}
                      className={[
                        "flex size-7 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold transition-colors",
                        r === true
                          ? "border-[color:var(--tone-success)] bg-[var(--tone-success-soft)] text-[color:var(--tone-success)]"
                          : "",
                        r === false
                          ? "border-[color:var(--tone-danger)] bg-[var(--tone-danger-soft)] text-[color:var(--tone-danger)]"
                          : "",
                        r === undefined && isCurrent ? "border-primary bg-primary text-primary-fg" : "",
                        r === undefined && !isCurrent && i < stepIndex
                          ? "border-border bg-secondary text-muted"
                          : "",
                        r === undefined && i > stepIndex ? "border-border text-muted opacity-50" : "",
                      ].join(" ")}
                    >
                      {s.step}
                    </div>
                    {i < c.steps.length - 1 && (
                      <div
                        className={[
                          "h-0.5 flex-1 rounded-full transition-colors",
                          i < stepIndex ? "bg-[color:var(--tone-success)]/50" : "bg-border",
                        ].join(" ")}
                      />
                    )}
                  </div>
                );
              })}
            </div>
            <div className="ml-2 flex shrink-0 items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-xs font-semibold">
              <Trophy className="size-3.5 text-primary" aria-hidden />
              {score} / {total}
            </div>
          </div>
        </div>

        <p className="mb-3 text-sm leading-relaxed text-muted">{c.clinical}</p>

        {done ? (
          <div className="rounded-[var(--radius-xl)] bg-card p-6 shadow-[var(--shadow-border)]">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
                  Cas terminé · Diagnostic final
                </p>
                <h1 className="mt-1 font-display text-2xl font-medium">{c.finalDiagnosis}</h1>
              </div>
              <div
                className={[
                  "flex size-20 shrink-0 flex-col items-center justify-center rounded-full border-4",
                  scorePercent >= 75
                    ? "border-[color:var(--tone-success)] bg-[var(--tone-success-soft)] text-[color:var(--tone-success)]"
                    : scorePercent >= 50
                      ? "border-[color:var(--tone-warn)] bg-[var(--tone-warn-soft)] text-[color:var(--tone-warn)]"
                      : "border-[color:var(--tone-danger)] bg-[var(--tone-danger-soft)] text-[color:var(--tone-danger)]",
                ].join(" ")}
              >
                <span className="font-display text-xl font-bold leading-none">{score}/{total}</span>
                <span className="mt-0.5 text-[10px] font-medium uppercase tracking-wide text-muted">
                  {scorePercent}%
                </span>
              </div>
            </div>

            <p className="mt-3 text-sm text-muted">{scoreMessage}</p>

            <h2 className="mt-6 font-medium">Signes clés à retenir</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
              {c.keyFindings.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>

            {c.linkedPathology ? (
              <Link
                to="/pathologie/$slug"
                params={{ slug: c.linkedPathology }}
                className="mt-6 inline-flex items-center gap-2 rounded-[var(--radius-md)] bg-primary px-4 py-2.5 text-sm font-medium text-primary-fg transition-opacity hover:opacity-90"
              >
                <BookOpen className="size-4" aria-hidden />
                Voir la fiche : {c.finalDiagnosis}
              </Link>
            ) : null}

            <div className="mt-8 flex flex-wrap gap-2">
              <Button onClick={handleRestart}>
                <RotateCcw className="mr-1.5 size-4" aria-hidden />
                Refaire ce cas
              </Button>
              <Link
                to="/imagerie"
                className="inline-flex items-center rounded-[var(--radius-md)] bg-secondary px-4 py-2 text-sm font-medium"
              >
                Retour à la liste
              </Link>
            </div>
          </div>
        ) : (
          <>
            <MedicalImage
              src={c.imageUrl}
              alt={c.imageAlt}
              source={c.source}
              sourceUrl={c.sourceUrl}
              license={c.license}
              licenseUrl={c.licenseUrl}
              overlay={<HighlightOverlay highlight={step!.highlight} />}
            />

            <div className="mt-8 rounded-[var(--radius-xl)] bg-card p-4 shadow-[var(--shadow-border)]">
              <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
                Étape {stepIndex + 1} / {c.steps.length} · {step!.step} — {step!.letter}
              </p>
              <h2 className="mt-2 font-medium">{step!.question}</h2>

              <div
                className="mt-3 space-y-2"
                role="radiogroup"
                aria-label={`Réponse à l'étape ${step!.step} — ${step!.letter}`}
                data-imaging-question={step!.step}
              >
                {step!.options.map((opt, i) => {
                  const selected = answer === i;
                  const correct = validated && i === step!.correctIndex;
                  const wrong = validated && selected && i !== step!.correctIndex;
                  return (
                    <button
                      key={opt}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={`Option ${i + 1} : ${opt}`}
                      onClick={() => !validated && setAnswer(i)}
                      disabled={validated}
                      className={[
                        "w-full rounded-[var(--radius-md)] border p-3 text-left text-sm transition-colors",
                        correct ? "border-[color:var(--tone-success)] bg-[var(--tone-success-soft)]" : "",
                        wrong ? "border-[color:var(--tone-danger)] bg-[var(--tone-danger-soft)]" : "",
                        !validated && selected ? "border-primary bg-primary-soft" : "",
                        !validated && !selected ? "border-border bg-card hover:bg-secondary" : "",
                        validated && !correct && !wrong ? "border-border opacity-60" : "",
                      ].join(" ")}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>

              {validated ? (
                <div
                  className={`mt-4 rounded-[var(--radius-md)] p-3 text-sm ${
                    isCorrect
                      ? "bg-[var(--tone-success-soft)] text-[color:var(--tone-success)]"
                      : "bg-[var(--tone-danger-soft)] text-[color:var(--tone-danger)]"
                  }`}
                >
                  <div className="flex items-center gap-2 font-medium">
                    {isCorrect ? <Check className="size-4" /> : <X className="size-4" />}
                    {isCorrect ? "Bonne réponse" : "Réponse incorrecte"}
                  </div>
                  <p className="mt-2 text-fg">{step!.explanation}</p>
                </div>
              ) : null}

              <div className="mt-4">
                {!validated ? (
                  <Button onClick={handleValidate} disabled={answer === null} className="w-full">
                    Valider
                  </Button>
                ) : (
                  <Button onClick={handleNext} className="w-full">
                    {isLast ? "Voir le diagnostic" : "Étape suivante"}
                  </Button>
                )}
              </div>
            </div>
          </>
        )}
      </Page>
    </Shell>
  );
}
