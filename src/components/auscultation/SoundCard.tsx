import { AudioLines, Pause, Play, Waves } from "lucide-react";
import { cn } from "@/lib/utils";
import type { RecordingClip } from "@/lib/auscultation/recordings";

const CATEGORY_TONE: Record<string, string> = {
  normal: "bg-emerald-500",
  valvulopathie: "bg-rose-500",
  pericarde: "bg-amber-500",
  "trouble-rythme": "bg-violet-500",
  craquement: "bg-sky-500",
  continu: "bg-teal-500",
  souffle: "bg-indigo-500",
};

function MiniWave({ clip }: { clip?: RecordingClip }) {
  if (!clip) {
    return (
      <span
        className="flex size-12 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-secondary text-subtle"
        aria-hidden
      >
        <AudioLines className="size-5" />
      </span>
    );
  }
  const step = Math.max(1, Math.floor(clip.peaks.length / 36));
  const bars = clip.peaks.filter((_, i) => i % step === 0).slice(0, 36);
  return (
    <svg
      viewBox="0 0 36 24"
      width="48"
      height="32"
      aria-hidden
      className="shrink-0 rounded-[var(--radius-sm)] bg-secondary/80 p-1"
    >
      {bars.map((p, i) => {
        const h = Math.max(1.2, p * 20);
        return (
          <rect
            key={i}
            x={i}
            y={12 - h / 2}
            width={0.72}
            height={h}
            rx={0.36}
            className={clip.kind === "heart" ? "fill-rose-400" : "fill-teal-400"}
          />
        );
      })}
    </svg>
  );
}

/**
 * Carte de la bibliothèque : un clic sélectionne ET lance l'écoute
 * (geste utilisateur → lecture autorisée). Les cartes sans enregistrement
 * réel passent par le moteur de synthèse et portent la mention « simulation ».
 */
export function SoundCard({
  entry,
  index,
  selected,
  playing,
  clip,
  focusLabels,
  summary,
  audioUnavailable,
  onSelect,
}: {
  entry: { id: string; label: string; categorie: string };
  index: number;
  selected: boolean;
  playing: boolean;
  clip?: RecordingClip;
  focusLabels: string[];
  summary: string;
  audioUnavailable?: boolean;
  onSelect: () => void;
}) {
  const tone = CATEGORY_TONE[entry.categorie] ?? "bg-slate-400";

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected ? "true" : undefined}
      aria-label={`${entry.label}${clip ? " — enregistrement réel" : " — simulation"} : sélectionner et écouter`}
      data-sound-id={entry.id}
      data-playing={playing ? "true" : "false"}
      className={cn(
        "group relative flex w-full items-start gap-3 overflow-hidden rounded-[var(--radius-md)] border p-3 text-left transition-[border-color,background-color,box-shadow,transform] duration-150 active:scale-[0.995]",
        selected
          ? "border-primary bg-primary-soft shadow-[var(--shadow-soft)]"
          : "border-border bg-card hover:border-border hover:bg-secondary",
      )}
    >
      <span className={cn("absolute inset-y-0 left-0 w-[3px]", selected ? tone : "bg-transparent")} aria-hidden />

      <span
        className={cn(
          "relative mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full transition-colors",
          playing
            ? "bg-primary text-primary-fg"
            : selected
              ? "bg-primary-soft text-primary"
              : "bg-secondary text-muted group-hover:text-fg",
        )}
      >
        {playing ? <Pause className="size-3.5" fill="currentColor" aria-hidden /> : <Play className="ml-0.5 size-3.5" fill="currentColor" aria-hidden />}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[10px] tabular-nums text-subtle">
            {String(index + 1).padStart(2, "0")}
          </span>
          <h3 className="min-w-0 flex-1 truncate text-sm font-medium leading-snug">{entry.label}</h3>
          {clip ? (
            <span className="shrink-0 rounded-full bg-primary-soft px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-primary">
              Réel
            </span>
          ) : (
            <span className="shrink-0 rounded-full bg-secondary px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-subtle">
              Synth
            </span>
          )}
        </div>
        <p className="mt-0.5 line-clamp-1 text-[11px] leading-snug text-muted">{summary}</p>
        {/* Signal visible sur la carte : pas seulement le bouton ou un badge. */}
        <p className="mt-0.5 text-[10px] leading-snug text-subtle" data-sound-source={clip ? "real" : "synthese"}>
          {clip
            ? "Enregistrement réel disponible"
            : audioUnavailable
              ? "Aucun enregistrement réel · lecture audio indisponible dans ce navigateur"
              : "Aucun enregistrement réel · son synthétisé"}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-1">
          <span className={cn("size-1.5 rounded-full", tone)} aria-hidden />
          {focusLabels.slice(0, 3).map((label) => (
            <span
              key={label}
              className="rounded-full bg-secondary px-1.5 py-0.5 text-[9px] font-medium text-muted"
            >
              {label}
            </span>
          ))}
        </div>
      </div>

      <div className="flex flex-col items-end gap-1">
        <MiniWave clip={clip} />
        {clip ? (
          <span className="inline-flex items-center gap-0.5 font-mono text-[9px] text-subtle">
            <Waves className="size-2.5" aria-hidden />
            {clip.durationSec.toFixed(0)} s
          </span>
        ) : null}
      </div>
    </button>
  );
}
