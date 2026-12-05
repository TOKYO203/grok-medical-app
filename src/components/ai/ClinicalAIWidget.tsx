import { useState } from "react";
import { ChevronDown, GraduationCap, Info, RefreshCw, Sparkles } from "lucide-react";
import { generateClinicalInsight } from "@/lib/ai/clinical-ai-engine";
import { useClinicalAI } from "@/lib/ai/useClinicalAI";
import { useOptimus } from "@/state/store";

/**
 * Encart pédagogique de la page Cas.
 *
 * LOT 1 — confiance : la progression affichée vient de l'état local réel
 * (`xp`, `casesCompleted`). Aucun cas, aucun XP et aucune recommandation ne
 * sont inventés ; l'encart ne prétend pas non plus être un « analyste ».
 */
export default function ClinicalAIWidget() {
  const [open, setOpen] = useState(false);
  const ai = useClinicalAI();
  const xp = useOptimus((s) => s.xp);
  const completedCases = useOptimus((s) => s.casesCompleted.length);
  const lastText = [...ai.messages].reverse().find((m) => m.role === "assistant")?.content;

  const insight = generateClinicalInsight(xp, completedCases);

  const buildPrompt = () =>
    `Contexte de progression (données locales de l'utilisateur) :
- XP : ${xp}
- Cas cliniques terminés : ${completedCases}
- Repère de progression : ${insight.title} — ${insight.message}

Propose 3 conseils d'étude concrets pour progresser, en t'appuyant sur le contenu
et les sources de la plateforme. Reste pédagogique : pas de diagnostic, pas de
prescription, et signale toute donnée manquante.`;

  return (
    <section
      className="w-full rounded-xl border bg-card shadow-[var(--shadow-border)]"
      aria-label="Optimus Clinical AI — tuteur pédagogique"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 p-5 text-left"
      >
        <div className="flex items-center gap-3">
          <span className="flex size-9 items-center justify-center rounded-full bg-primary-soft text-primary">
            <GraduationCap className="size-4" aria-hidden />
          </span>
          <div>
            <h2 className="font-display text-lg font-medium">Optimus Clinical AI</h2>
            <p className="text-xs text-muted">
              {open
                ? "Tuteur pédagogique — outil d'aide à la révision"
                : `${xp} XP · ${completedCases} cas ${completedCases === 1 ? "terminé" : "terminés"}`}
            </p>
          </div>
        </div>
        <ChevronDown
          className={`size-5 text-muted transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden
        />
      </button>

      {open && (
        <div className="space-y-4 border-t border-border p-5">
          <div>
            <h3 className="font-semibold">Repère de progression</h3>
            <p className="mt-1 text-sm text-muted">
              {insight.title} — {insight.message}
            </p>
            <p className="mt-1 text-xs text-muted">
              Calculé sur cet appareil à partir de ton XP et des cas que tu as terminés.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => ai.run(buildPrompt())}
              disabled={ai.status === "streaming"}
              className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-fg transition-opacity disabled:opacity-40"
            >
              <Sparkles className="size-4" aria-hidden />
              {ai.status === "streaming"
                ? "Réponse en cours…"
                : ai.status === "done"
                  ? "Relancer"
                  : "Demander des conseils d'étude"}
            </button>

            {ai.status !== "idle" && ai.status !== "streaming" && (
              <button
                type="button"
                onClick={ai.reset}
                className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm text-muted hover:text-foreground"
              >
                <RefreshCw className="size-3.5" aria-hidden />
                Réinitialiser
              </button>
            )}
          </div>

          {lastText && (
            <div className="rounded-[var(--radius-md)] bg-secondary p-4 text-sm leading-relaxed whitespace-pre-wrap">
              {lastText}
              {ai.status === "streaming" && (
                <span className="ml-0.5 inline-block h-4 w-1 animate-pulse bg-primary align-middle" />
              )}
            </div>
          )}

          {ai.status === "error" && (
            <div className="rounded-[var(--radius-md)] border border-danger/30 bg-danger/10 p-3 text-xs text-danger">
              {ai.error}
            </div>
          )}

          <div className="flex items-start gap-2 rounded-[var(--radius-md)] bg-secondary p-3 text-xs text-muted">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
            <p>
              Outil pédagogique : ni diagnostic, ni conduite à tenir. Il s’appuie sur le contenu et
              les sources de la plateforme ; la validation éditoriale reste humaine.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
