import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle, Check, Copy, Printer, RotateCcw, Stethoscope } from "lucide-react";
import { Page, PageHeader, Shell } from "@/components/shell";

export const Route = createFileRoute("/ecg/methode")({
  component: MethodeEcgPage,
});

type Step = {
  id: string;
  n: number;
  title: string;
  goal: string;
  actions: string[];
  thresholds: { label: string; value: string }[];
  trap: string;
};

const STEPS: Step[] = [
  {
    id: "qualite",
    n: 1,
    title: "Identification et qualité",
    goal: "S'assurer que le tracé est mesurable avant de l'interpréter.",
    actions: [
      "Vérifier l'identité, la date et l'heure.",
      "Lire la vitesse (25 mm/s) et le gain (10 mm/mV).",
      "Repérer le créneau d'étalonnage : 1 mV = 10 mm.",
      "Contrôler les 12 dérivations et l'absence d'artefact majeur.",
    ],
    thresholds: [
      { label: "Vitesse", value: "25 mm/s" },
      { label: "Gain", value: "10 mm/mV" },
      { label: "Étalonnage", value: "1 mV = 10 mm" },
    ],
    trap: "Un tracé bruité, mal étalonné ou inversé ne s'interprète pas : il se refait.",
  },
  {
    id: "frequence",
    n: 2,
    title: "Fréquence",
    goal: "Compter les battements et repérer une bradycardie ou une tachycardie.",
    actions: [
      "Rythme régulier : FC = 300 / grands carreaux entre deux R.",
      "Mesure fine : FC = 1500 / petits carreaux.",
      "Rythme irrégulier : nombre de QRS sur 6 s × 10.",
    ],
    thresholds: [
      { label: "Bradycardie", value: "< 60/min" },
      { label: "Normal", value: "60-100/min" },
      { label: "Tachycardie", value: "> 100/min" },
    ],
    trap: "Une FC à 150/min régulière doit faire chercher un flutter 2:1, pas une tachycardie sinusale.",
  },
  {
    id: "rythme",
    n: 3,
    title: "Rythme",
    goal: "Déterminer l'origine du rythme et sa régularité.",
    actions: [
      "Y a-t-il une P avant chaque QRS ?",
      "La P est-elle positive en II et négative en aVR ?",
      "Le PR est-il constant ?",
      "Le R-R est-il régulier, régulièrement irrégulier ou anarchique ?",
    ],
    thresholds: [
      { label: "Sinusal", value: "P+ en II, PR constant" },
      { label: "FA", value: "Pas de P, R-R anarchique" },
      { label: "Flutter", value: "Dents de scie, souvent 150/min" },
    ],
    trap: "Une irrégularité « régulière » (Wenckebach) n'est pas une FA : chercher le motif.",
  },
  {
    id: "axe",
    n: 4,
    title: "Axe du QRS",
    goal: "Situer la direction de la dépolarisation dans le plan frontal.",
    actions: [
      "Méthode rapide : I et aVF (quadrants).",
      "Confirmer avec II pour une déviation gauche.",
      "Vérifier la dérivation isodiphasique et sa perpendiculaire.",
    ],
    thresholds: [
      { label: "Normal", value: "−30° à +90°" },
      { label: "Gauche", value: "< −30°" },
      { label: "Droite", value: "> +90°" },
    ],
    trap: "Une inversion d'électrodes des membres fabrique une fausse déviation axiale.",
  },
  {
    id: "intervalles",
    n: 5,
    title: "Intervalles et ondes",
    goal: "Mesurer PR, QRS, QT et décrire P et QRS.",
    actions: [
      "PR : du début de P au début du QRS.",
      "QRS : du début de q/r au dernier retour à la ligne de base.",
      "QT : du début du QRS à la fin de T (tangente), puis QTc = QT / √RR.",
      "Décrire P (durée, amplitude, morphologie) et QRS (largeur, Q pathologique).",
    ],
    thresholds: [
      { label: "PR", value: "120-200 ms" },
      { label: "QRS", value: "< 120 ms" },
      { label: "QTc", value: "< 450 ms (H) / < 460 ms (F)" },
    ],
    trap: "Une onde U ample n'appartient pas au QT : elle allonge le QU, pas le QT.",
  },
  {
    id: "hypertrophie",
    n: 6,
    title: "Hypertrophie",
    goal: "Chercher des signes de masse ou de surcharge.",
    actions: [
      "HVG : Sokolow-Lyon (S V1 + R V5/V6 ≥ 35 mm), Cornell (R aVL + S V3).",
      "HVD : R dominant en V1, axe droit, T inversée V1-V3.",
      "Atriale gauche : P ≥ 120 ms, bifide, négativité terminale en V1.",
      "Atriale droite : P ≥ 2,5 mm en II, axe droit.",
    ],
    thresholds: [
      { label: "Sokolow-Lyon", value: "≥ 35 mm" },
      { label: "Cornell", value: "> 28 mm (H) / > 20 mm (F)" },
      { label: "P en II", value: "< 2,5 mm, < 120 ms" },
    ],
    trap: "Un sportif jeune et mince a des voltages élevés sans hypertrophie.",
  },
  {
    id: "repolarisation",
    n: 7,
    title: "Repolarisation : ST, T et ondes Q",
    goal: "Repérer une ischémie, une lésion ou une séquelle de nécrose.",
    actions: [
      "ST : isoélectrique ? sus- ou sous-décalé ? de quelle forme ?",
      "Miroir : un sous-décalage opposé renforce un SCA.",
      "T : positive là où le QRS est positif, asymétrique.",
      "Q : large (≥ 40 ms) et/ou profonde (≥ 1/3 du R) ?",
    ],
    thresholds: [
      { label: "Sus-décalage ST+", value: "≥ 1 mm dans 2 dérivations contiguës" },
      { label: "V2-V3", value: "≥ 2 mm (H ≥ 40 ans) / ≥ 2,5 mm (H < 40) / ≥ 1,5 mm (F)" },
      { label: "Onde Q", value: "≥ 40 ms et/ou ≥ 1/3 du R" },
    ],
    trap: "Un sus-décalage concave diffus sans miroir évoque une péricardite, pas un SCA.",
  },
  {
    id: "conclusion",
    n: 8,
    title: "Synthèse et commentaires",
    goal: "Écrire un diagnostic électrocardiographique, puis un commentaire clinique.",
    actions: [
      "Rédiger le diagnostic ECG pur : rythme, FC, axe, intervalles, repolarisation.",
      "Séparer les commentaires cliniques : hypothèses, urgences, examens.",
      "Comparer à un ECG antérieur si disponible.",
      "Signaler explicitement les drapeaux rouges.",
    ],
    thresholds: [
      { label: "Compte rendu", value: "Mesures + conclusion" },
      { label: "Drapeaux rouges", value: "Appel immédiat" },
    ],
    trap: "« ECG normal » sans rythme, FC, PR, QRS et QTc n'est pas un compte rendu.",
  },
];

const RED_FLAGS = [
  "Sus-décalage ST dans ≥ 2 dérivations contiguës (ou BBG nouveau douloureux)",
  "Tachycardie ventriculaire, torsades de pointes, fibrillation ventriculaire",
  "BAV II Mobitz II ou BAV III symptomatique",
  "Hyperkaliémie avec QRS large",
  "QTc > 500 ms ou torsade",
  "Tachycardie > 150/min mal tolérée",
];

const REPORT_TEMPLATE = `Rythme : sinusal, régulier, FC 72/min.
Axe : normal (+60°).
PR : 160 ms. QRS : 90 ms. QTc : 420 ms.
P normale. Pas de critère d'hypertrophie.
ST isoélectrique, ondes T concordantes, pas d'onde Q pathologique.
Conclusion : ECG normal.`;

const STORAGE_KEY = "ecg-methode-checklist-v1";

function MethodeEcgPage() {
  const [checked, setChecked] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) setChecked(parsed.filter((x): x is string => typeof x === "string"));
      }
    } catch {
      /* stockage indisponible : on continue sans persistance */
    }
  }, []);

  function toggle(id: string) {
    setChecked((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignoré */
      }
      return next;
    });
  }

  function reset() {
    setChecked([]);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignoré */
    }
  }

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(REPORT_TEMPLATE);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  const pct = useMemo(() => Math.round((checked.length / STEPS.length) * 100), [checked.length]);

  return (
    <Shell title="ECG · Méthode de lecture">
      <Page className="mx-auto max-w-4xl">
        <PageHeader
          kicker="Fiche méthode"
          title="Lire un ECG en 8 étapes"
          description="La checklist à garder sous les yeux : seuils, réflexes et pièges. À utiliser devant chaque tracé, jusqu'à l'automatisme."
        />

        <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
          <Link
            to="/ecg"
            className="rounded-lg border border-border px-3 py-1.5 text-sm text-muted transition hover:border-border-strong hover:text-fg"
          >
            ← Parcours ECG
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm text-muted transition hover:border-border-strong hover:text-fg"
          >
            <Printer className="size-4" aria-hidden /> Imprimer
          </button>
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm text-muted transition hover:border-border-strong hover:text-fg"
          >
            <RotateCcw className="size-4" aria-hidden /> Réinitialiser
          </button>
          <span className="ml-auto text-sm text-muted">
            {checked.length}/{STEPS.length} étapes vérifiées · {pct}%
          </span>
        </div>

        <div className="mb-6 h-1.5 overflow-hidden rounded-full bg-secondary print:hidden">
          <div className="h-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
        </div>

        <div className="grid gap-6 lg:grid-cols-[190px_1fr]">
          <nav className="hidden self-start lg:block print:hidden" aria-label="Étapes de lecture">
            <ol className="sticky top-24 space-y-1 text-sm">
              {STEPS.map((s) => (
                <li key={s.id}>
                  <a
                    href={`#${s.id}`}
                    className="flex items-center gap-2 rounded-md px-2 py-1.5 text-muted transition hover:bg-secondary hover:text-fg"
                  >
                    <span className="font-mono text-[11px] text-subtle">{String(s.n).padStart(2, "0")}</span>
                    {s.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <div className="space-y-4">
            {STEPS.map((step) => {
              const done = checked.includes(step.id);
              return (
                <section
                  key={step.id}
                  id={step.id}
                  className="scroll-mt-24 rounded-[var(--radius-lg)] bg-card p-5 shadow-[var(--shadow-border)]"
                >
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft font-mono text-sm font-semibold text-primary">
                      {step.n}
                    </span>
                    <div className="min-w-0 flex-1">
                      <h2 className="font-display text-lg font-medium leading-snug">{step.title}</h2>
                      <p className="mt-0.5 text-sm text-muted">{step.goal}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggle(step.id)}
                      aria-pressed={done}
                      aria-label={done ? `Marquer l'étape ${step.title} comme à revoir` : `Marquer l'étape ${step.title} comme vérifiée`}
                      className={
                        "flex size-8 shrink-0 items-center justify-center rounded-full border transition print:hidden " +
                        (done
                          ? "border-transparent bg-success text-white"
                          : "border-border text-subtle hover:border-border-strong hover:text-fg")
                      }
                    >
                      <Check className="size-4" aria-hidden />
                    </button>
                  </div>

                  <ul className="mt-3 space-y-1.5 pl-11 text-sm">
                    {step.actions.map((a, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="mt-2 size-1 shrink-0 rounded-full bg-subtle" />
                        <span>{a}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-3 flex flex-wrap gap-2 pl-11">
                    {step.thresholds.map((t) => (
                      <span
                        key={t.label}
                        className="rounded-full bg-secondary px-2.5 py-1 font-mono text-[11px] text-fg"
                      >
                        <span className="text-subtle">{t.label} · </span>
                        {t.value}
                      </span>
                    ))}
                  </div>

                  <p className="mt-3 flex items-start gap-2 rounded-[var(--radius-md)] bg-[var(--tone-warn-soft)] px-3 py-2 text-xs text-fg">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-[color:var(--tone-warn)]" aria-hidden />
                    <span><strong className="font-semibold">Piège :</strong> {step.trap}</span>
                  </p>
                </section>
              );
            })}

            <section className="rounded-[var(--radius-lg)] bg-[var(--tone-danger-soft)] p-5 ring-1 ring-[var(--tone-danger-border)]">
              <h2 className="flex items-center gap-2 font-display text-lg font-medium">
                <AlertTriangle className="size-5 text-[color:var(--tone-danger)]" aria-hidden />
                Drapeaux rouges — appel immédiat
              </h2>
              <ul className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                {RED_FLAGS.map((f) => (
                  <li key={f} className="flex gap-2">
                    <span className="mt-2 size-1 shrink-0 rounded-full bg-[color:var(--tone-danger)]" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-[var(--radius-lg)] bg-card p-5 shadow-[var(--shadow-border)]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 font-display text-lg font-medium">
                    <Stethoscope className="size-5 text-primary" aria-hidden />
                    Modèle de compte rendu
                  </h2>
                  <p className="mt-0.5 text-sm text-muted">
                    À adapter : toujours rythme, FC, axe, intervalles, hypertrophie, repolarisation, conclusion.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={copyReport}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm text-muted transition hover:border-border-strong hover:text-fg print:hidden"
                >
                  <Copy className="size-4" aria-hidden /> {copied ? "Copié" : "Copier"}
                </button>
              </div>
              <pre className="mt-3 overflow-x-auto whitespace-pre-wrap rounded-[var(--radius-md)] bg-secondary p-3 font-mono text-xs leading-relaxed text-fg">
{REPORT_TEMPLATE}
              </pre>
            </section>

            <p className="text-xs text-subtle">
              Contenu pédagogique pour étudiants — ne remplace pas l'avis d'un médecin ni le jugement clinique.
              Références de lecture : J. Hampton, <em>The ECG Made Easy</em> ; recommandations ESC sur le SCA et les
              arythmies.
            </p>
          </div>
        </div>
      </Page>
    </Shell>
  );
}
