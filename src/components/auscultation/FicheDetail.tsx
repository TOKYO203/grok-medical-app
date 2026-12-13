import type { ReactNode } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Ear,
  Gauge,
  HeartPulse,
  Info,
  ShieldCheck,
  Wind,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  foyerById,
  pulmonaireZoneById,
  type AuscultationFiche,
  type PulmonaireFiche,
} from "@/lib/auscultation/catalog";
import {
  QUALITY_TIER_LABEL,
  formatDuration,
  formatSampleRate,
  qualityTier,
  recordingSource,
  type RecordingClip,
} from "@/lib/auscultation/recordings";

export const CATEGORIE_LABEL: Record<string, string> = {
  normal: "Normal",
  valvulopathie: "Valvulopathie",
  pericarde: "Péricarde",
  "trouble-rythme": "Trouble du rythme",
  craquement: "Craquement",
  continu: "Bruit continu",
  souffle: "Souffle",
};

function Section({ title, icon, children }: { title: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-t border-border pt-4 first:border-0 first:pt-0">
      <h3 className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
        {icon}
        {title}
      </h3>
      <div className="mt-2 text-sm leading-relaxed text-fg">{children}</div>
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-subtle">{label}</p>
      <div className="mt-0.5 text-sm leading-relaxed text-fg">{children}</div>
    </div>
  );
}

function Chips({ items }: { items: string[] }) {
  if (!items || items.length === 0) return <span className="text-sm text-muted">—</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <span key={item} className="optimus-type-badge bg-secondary text-muted">
          {item}
        </span>
      ))}
    </div>
  );
}

function Bullets({ items, tone }: { items: string[]; tone?: "warn" }) {
  if (!items || items.length === 0) return <span className="text-sm text-muted">—</span>;
  return (
    <ul className="space-y-1.5">
      {items.map((item) => (
        <li key={item} className="flex gap-2">
          <span
            aria-hidden
            className={cn(
              "mt-1.5 size-1.5 shrink-0 rounded-full",
              tone === "warn" ? "bg-accent" : "bg-primary",
            )}
          />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

function QualityRow({ clip }: { clip: RecordingClip }) {
  const tier = qualityTier(clip);
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <QualityTile label="SNR" value={`${clip.snrDb.toFixed(0)} dB`} />
      <QualityTile label="Écrêtage" value={`${clip.clippingPct.toFixed(2)} %`} />
      <QualityTile label="Durée" value={`${formatDuration(clip.durationSec)} s`} />
      <QualityTile
        label="Source"
        value={formatSampleRate(clip.sourceSampleRate)}
        hint={`${QUALITY_TIER_LABEL[tier]} · MP3 ${clip.encoding.bitrateKbps} kbit/s`}
      />
    </div>
  );
}

function QualityTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-[var(--radius-sm)] bg-secondary px-2.5 py-2">
      <p className="text-[9px] font-medium uppercase tracking-[0.12em] text-subtle">{label}</p>
      <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-fg">{value}</p>
      {hint ? <p className="text-[9px] text-muted">{hint}</p> : null}
    </div>
  );
}

function Provenance({
  ficheSource,
  clip,
}: {
  ficheSource: { type: string; reference: string; license: string };
  clip?: RecordingClip;
}) {
  return (
    <div className="rounded-[var(--radius-md)] bg-secondary p-3 text-[11px] leading-relaxed text-muted">
      <p className="flex items-center gap-1.5 font-medium text-fg">
        <ShieldCheck className="size-3.5 text-primary" aria-hidden />
        Traçabilité
      </p>
      <p className="mt-1.5">
        <span className="font-medium text-fg">Fiche :</span> {ficheSource.reference} — {ficheSource.license}.
      </p>
      {clip ? (
        <>
          <p className="mt-1">
            <span className="font-medium text-fg">Enregistrement :</span>{" "}
            {recordingSource(clip.source).name} ({recordingSource(clip.source).license}) —{" "}
            {clip.subject.ageGroup ?? `${clip.subject.ageYears} ans`}
            {clip.subject.sex ? `, ${clip.subject.sex === "Female" || clip.subject.sex === "F" ? "femme" : "homme"}` : ""}
            , site {clip.subject.site}.
          </p>
          <p className="mt-1">
            <span className="font-medium text-fg">Modifications :</span>{" "}
            {recordingSource(clip.source).changes}
          </p>
        </>
      ) : (
        <p className="mt-1">
          <span className="font-medium text-fg">Son :</span> synthèse temps réel (Web Audio), sans
          fichier audio embarqué.
        </p>
      )}
    </div>
  );
}

function RealRecordingBlock({ clip }: { clip: RecordingClip }) {
  const source = recordingSource(clip.source);
  return (
    <Section title="Lecture de l'enregistrement" icon={<Ear className="size-3" aria-hidden />}>
      <div className="rounded-[var(--radius-md)] border border-primary bg-primary-soft p-3">
        <p className="flex items-start gap-2 text-fg">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          <span>{clip.note}</span>
        </p>
        <p className="mt-2 flex items-start gap-2 text-xs text-muted">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>{clip.limits}</span>
        </p>
      </div>
      <div className="mt-3">
        <QualityRow clip={clip} />
      </div>
      <a
        href={source.url}
        target="_blank"
        rel="noreferrer noopener"
        className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-primary underline-offset-2 hover:underline"
      >
        {source.publisher} · {source.license}
        <ArrowUpRight className="size-3" aria-hidden />
      </a>
    </Section>
  );
}

function SynthNotice() {
  return (
    <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-amber-500/25 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
      <Gauge className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        <strong className="font-semibold">Simulation sonore.</strong> Aucun enregistrement réel
        vérifié n'est disponible pour cette fiche : le son est synthétisé (timing et timbre
        pédagogiques), pas prélevé sur un patient.
      </span>
    </div>
  );
}

/* ─────────────────────────── Fiche cardiaque ─────────────────────────── */

export function HeartFicheDetail({
  fiche,
  clip,
  playing,
  canPlay,
  onToggle,
}: {
  fiche: AuscultationFiche;
  clip?: RecordingClip;
  playing: boolean;
  canPlay: boolean;
  onToggle: () => void;
}) {
  const params = fiche.audio.params as { systoleMs?: number; diastoleMs?: number };

  return (
    <article className="overflow-hidden rounded-[var(--radius-lg)] bg-card shadow-[var(--shadow-border)]">
      <div className="h-1 w-full bg-gradient-to-r from-primary via-primary/60 to-transparent" />
      <div className="p-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="optimus-type-badge bg-secondary text-muted">
                {CATEGORIE_LABEL[fiche.categorie] ?? fiche.categorie}
              </span>
              {clip ? (
                <span className="optimus-type-badge bg-primary-soft text-primary">Réel</span>
              ) : (
                <span className="optimus-type-badge bg-amber-500/15 text-amber-700 dark:text-amber-300">
                  Simulation
                </span>
              )}
            </div>
            <h2 className="mt-2 font-display text-xl font-medium tracking-tight">{fiche.label}</h2>
            <p className="mt-0.5 font-mono text-[11px] text-subtle">{fiche.timing.schema}</p>
          </div>
          <button
            type="button"
            onClick={onToggle}
            disabled={!canPlay}
            className="optimus-type-badge shrink-0 bg-primary px-3 py-1.5 text-[11px] font-semibold text-primary-fg"
          >
            {playing ? "Arrêter" : "Écouter"}
          </button>
        </header>

        {!canPlay && !clip ? (
          <p
            className="mt-3 rounded-[var(--radius-sm)] bg-secondary px-3 py-2 text-xs leading-relaxed text-muted"
            role="status"
            data-audio-fallback="fiche-unsupported"
          >
            Lecture audio indisponible : votre navigateur ne prend pas en charge la synthèse
            audio. Ouvrez une fiche avec enregistrement réel pour écouter.
          </p>
        ) : null}

        <div className="mt-4 grid gap-x-4 gap-y-3 sm:grid-cols-2">
          <Field label="Foyers">
            <ul className="space-y-0.5">
              {fiche.foyer.map((id) => {
                const f = foyerById(id);
                return (
                  <li key={id} className="text-xs leading-relaxed">
                    <span className="font-medium">{f?.label ?? id}</span>
                    {f ? <span className="text-muted"> — {f.localisation}</span> : null}
                  </li>
                );
              })}
            </ul>
          </Field>
          <Field label="Phase">{fiche.timing.phase}</Field>
          <Field label="Timbre">{fiche.timbre}</Field>
          <Field label="Irradiation">{fiche.irradiation}</Field>
        </div>

        <div className="mt-4 rounded-[var(--radius-md)] bg-secondary p-3">
          <TimingStrip systoleMs={params.systoleMs} diastoleMs={params.diastoleMs} />
          <p className="mt-2 text-xs leading-relaxed text-muted">{fiche.timing.description}</p>
        </div>

        <div className="mt-4 space-y-4">
          {clip ? <RealRecordingBlock clip={clip} /> : <SynthNotice />}

          <Section title="Manœuvres" icon={<HeartPulse className="size-3" aria-hidden />}>
            <Bullets items={fiche.manoeuvres} />
          </Section>

          <Section title="Orientation">
            <div className="space-y-2.5">
              <Field label="Diagnostics associés">
                <Chips items={fiche.diagnostics_associes} />
              </Field>
              <Field label="Symptômes">
                <Chips items={fiche.symptomes} />
              </Field>
              <Field label="Palpation">{fiche.palpation}</Field>
            </div>
          </Section>

          <Section title="Pièges" icon={<AlertTriangle className="size-3 text-accent" aria-hidden />}>
            <Bullets items={fiche.pieges} tone="warn" />
          </Section>

          <Section title="Items du programme">
            <Chips items={fiche.items_programme} />
          </Section>

          <Provenance ficheSource={fiche.source} clip={clip} />
        </div>
      </div>
    </article>
  );
}

/* ─────────────────────────── Fiche pulmonaire ─────────────────────────── */

export function LungFicheDetail({
  fiche,
  clip,
  playing,
  canPlay,
  onToggle,
}: {
  fiche: PulmonaireFiche;
  clip?: RecordingClip;
  playing: boolean;
  canPlay: boolean;
  onToggle: () => void;
}) {
  const params = fiche.audio.params as { inspirationMs?: number; expirationMs?: number };

  return (
    <article className="overflow-hidden rounded-[var(--radius-lg)] bg-card shadow-[var(--shadow-border)]">
      <div className="h-1 w-full bg-gradient-to-r from-primary via-primary/60 to-transparent" />
      <div className="p-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="optimus-type-badge bg-secondary text-muted">
                {CATEGORIE_LABEL[fiche.categorie] ?? fiche.categorie}
              </span>
              {clip ? (
                <span className="optimus-type-badge bg-primary-soft text-primary">
                  Réel
                </span>
              ) : (
                <span className="optimus-type-badge bg-amber-500/15 text-amber-700 dark:text-amber-300">
                  Simulation
                </span>
              )}
            </div>
            <h2 className="mt-2 font-display text-xl font-medium tracking-tight">{fiche.label}</h2>
            <p className="mt-0.5 font-mono text-[11px] text-subtle">{fiche.timing.schema}</p>
          </div>
          <button
            type="button"
            onClick={onToggle}
            disabled={!canPlay}
            className="optimus-type-badge shrink-0 bg-primary px-3 py-1.5 text-[11px] font-semibold text-white"
          >
            {playing ? "Arrêter" : "Écouter"}
          </button>
        </header>

        {!canPlay && !clip ? (
          <p
            className="mt-3 rounded-[var(--radius-sm)] bg-secondary px-3 py-2 text-xs leading-relaxed text-muted"
            role="status"
            data-audio-fallback="fiche-unsupported"
          >
            Lecture audio indisponible : votre navigateur ne prend pas en charge la synthèse
            audio. Ouvrez une fiche avec enregistrement réel pour écouter.
          </p>
        ) : null}

        <div className="mt-4 grid gap-x-4 gap-y-3 sm:grid-cols-2">
          <Field label="Zones d'auscultation">
            <div className="flex flex-wrap gap-1.5">
              {fiche.zone.map((z) => (
                <span key={z} className="optimus-type-badge bg-secondary text-muted">
                  {pulmonaireZoneById(z)?.label ?? z}
                </span>
              ))}
            </div>
          </Field>
          <Field label="Phase">{fiche.timing.phase}</Field>
          <Field label="Timbre">{fiche.timbre}</Field>
          <Field label="Fréquence">{fiche.frequence}</Field>
          <Field label="Localisation">{fiche.localisation}</Field>
        </div>

        <div className="mt-4 rounded-[var(--radius-md)] bg-secondary p-3">
          <RespiratoryStrip
            inspirationMs={params.inspirationMs}
            expirationMs={params.expirationMs}
            phase={fiche.timing.phase}
          />
          <p className="mt-2 text-xs leading-relaxed text-muted">
            <span className="font-medium text-fg">Moment : </span>
            {fiche.timing.moment} — <span className="font-medium text-fg">Caractère : </span>
            {fiche.timing.caractere}
          </p>
        </div>

        <div className="mt-4 space-y-4">
          {clip ? <RealRecordingBlock clip={clip} /> : <SynthNotice />}

          <Section title="Variations (manœuvres)" icon={<Wind className="size-3" aria-hidden />}>
            {fiche.variations.length === 0 ? (
              <span className="text-sm text-muted">—</span>
            ) : (
              <ul className="space-y-2">
                {fiche.variations.map((v) => (
                  <li key={v.manoeuvre} className="flex flex-col gap-0.5">
                    <span className="flex gap-2">
                      <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />
                      <span className="font-medium">{v.manoeuvre}</span>
                    </span>
                    <span className="pl-[14px] text-sm text-muted">{v.effet}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Orientation">
            <div className="space-y-2.5">
              <Field label="Pathologies associées">
                <Chips items={fiche.pathologies_associees} />
              </Field>
              <Field label="Diagnostics différentiels">
                <Chips items={fiche.diagnostics_differentiels} />
              </Field>
            </div>
          </Section>

          <Section title="Pièges" icon={<AlertTriangle className="size-3 text-accent" aria-hidden />}>
            <Bullets items={fiche.pieges} tone="warn" />
          </Section>

          <Section title="Items du programme">
            <Chips items={fiche.items_programme} />
          </Section>

          <Provenance ficheSource={fiche.source} clip={clip} />
        </div>
      </div>
    </article>
  );
}

/* ─────────────────────────── Frise cardiaque ─────────────────────────── */

export function TimingStrip({
  systoleMs = 340,
  diastoleMs = 480,
}: {
  systoleMs?: number;
  diastoleMs?: number;
}) {
  const total = Math.max(1, systoleMs + diastoleMs);
  const systolePct = (systoleMs / total) * 100;
  return (
    <div>
      <div className="flex items-stretch gap-1 rounded-full bg-card p-1.5 shadow-[var(--shadow-border)]">
        <span className="flex shrink-0 items-center rounded-full bg-primary px-2 py-0.5 font-mono text-[9px] font-bold text-primary-fg">
          B1
        </span>
        <div className="flex min-w-0 flex-col justify-center" style={{ width: `${systolePct}%` }}>
          <div className="h-1 rounded-full bg-primary/45" />
          <span className="mt-0.5 truncate text-[9px] uppercase tracking-wider text-muted">systole</span>
        </div>
        <span className="flex shrink-0 items-center rounded-full bg-secondary px-2 py-0.5 font-mono text-[9px] font-bold text-fg ring-1 border border-accent">
          B2
        </span>
        <div className="flex min-w-0 flex-1 flex-col justify-center">
          <div className="h-1 rounded-full bg-accent" />
          <span className="mt-0.5 truncate text-[9px] uppercase tracking-wider text-muted">diastole</span>
        </div>
      </div>
      <div className="mt-1 flex justify-between font-mono text-[9px] tabular-nums text-subtle">
        <span>{systoleMs} ms</span>
        <span>{diastoleMs} ms</span>
      </div>
    </div>
  );
}

/* ─────────────────────────── Frise respiratoire ─────────────────────────── */

export function RespiratoryStrip({
  inspirationMs = 1400,
  expirationMs = 2200,
  phase,
}: {
  inspirationMs?: number;
  expirationMs?: number;
  phase?: string;
}) {
  const total = Math.max(1, inspirationMs + expirationMs);
  const inspPct = (inspirationMs / total) * 100;
  const expiFocused = !!phase && phase.startsWith("expiratoire");
  const inspiFocused = !!phase && phase.startsWith("inspiratoire");

  return (
    <div>
      <div className="flex items-stretch gap-1 rounded-full bg-card p-1.5 shadow-[var(--shadow-border)]">
        <div
          className={cn(
            "flex min-w-0 flex-col justify-center rounded-full px-1",
            inspiFocused && "ring-1 ring-primary/50",
          )}
          style={{ width: `${inspPct}%` }}
        >
          <div className={cn("h-1 rounded-full", inspiFocused ? "bg-primary" : "bg-primary/45")} />
          <span className="mt-0.5 truncate text-[9px] uppercase tracking-wider text-muted">
            inspiration
          </span>
        </div>
        <div
          className={cn(
            "flex min-w-0 flex-1 flex-col justify-center rounded-full px-1",
            expiFocused && "ring-1 ring-1 ring-accent",
          )}
        >
          <div className={cn("h-1 rounded-full", expiFocused ? "bg-accent" : "bg-accent")} />
          <span className="mt-0.5 truncate text-[9px] uppercase tracking-wider text-muted">
            expiration
          </span>
        </div>
      </div>
      <div className="mt-1 flex justify-between font-mono text-[9px] tabular-nums text-subtle">
        <span>{inspirationMs} ms</span>
        <span>{expirationMs} ms</span>
      </div>
    </div>
  );
}
