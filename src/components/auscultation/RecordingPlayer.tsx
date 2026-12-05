import { useId } from "react";
import { Pause, Play, Repeat2, Waves } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  QUALITY_TIER_LABEL,
  formatDuration,
  formatSampleRate,
  qualityTier,
  type RecordingClip,
} from "@/lib/auscultation/recordings";
import { RATES, usePlaybackControls, usePlaybackTime } from "./playback";

const TONE = {
  heart: { wave: "#F08A7A", waveSoft: "#4A2A2A", grid: "rgba(240,138,122,0.10)" },
  lung: { wave: "#5FD3C4", waveSoft: "#1F3B3A", grid: "rgba(95,211,196,0.10)" },
} as const;

/**
 * Lecteur d'un enregistrement réel : forme d'onde interactive, curseur,
 * boucle et vitesse. Le panneau est volontairement sombre (« moniteur »)
 * pour se distinguer de la planche anatomique claire.
 */
export function RecordingPlayer({
  clip,
  className,
  height = 104,
}: {
  clip: RecordingClip;
  className?: string;
  height?: number;
}) {
  const controls = usePlaybackControls();
  const { time } = usePlaybackTime();
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const tone = TONE[clip.kind];
  const isActive = controls.activeId === clip.id;
  const isPlaying = isActive && controls.playing;
  const total = isActive && controls.duration > 0 ? controls.duration : clip.durationSec;
  const progress = isActive ? Math.max(0, Math.min(1, time / Math.max(total, 0.001))) : 0;
  const tier = qualityTier(clip);

  const W = 600;
  const H = height;
  const mid = H / 2;
  const barW = 1.9;
  const step = W / clip.peaks.length;

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-[var(--radius-md)] border border-white/10 text-white",
        className,
      )}
      style={{
        background: "linear-gradient(160deg,#0A0D12 0%,#10161F 60%,#0C1117 100%)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-[#F08A7A]/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#FFB4A6]">
            <span className="size-1.5 rounded-full bg-[#FF8E7A]" aria-hidden />
            Enregistrement réel
          </span>
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[10px] font-medium",
              tier === "excellent" || tier === "solide"
                ? "bg-emerald-400/15 text-emerald-300"
                : tier === "correct"
                  ? "bg-amber-400/15 text-amber-300"
                  : "bg-orange-400/15 text-orange-300",
            )}
          >
            QC {QUALITY_TIER_LABEL[tier]}
          </span>
        </div>
        <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-white/45">
          {formatSampleRate(clip.sourceSampleRate)} source · {clip.snrDb.toFixed(0)} dB SNR
        </span>
      </div>

      {/* Forme d'onde + progression */}
      <div className="relative mt-1 px-2">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          width="100%"
          height={H}
          className="block w-full touch-none"
          preserveAspectRatio="none"
          role="slider"
          tabIndex={0}
          aria-label={`Position de lecture de ${clip.note.slice(0, 40)}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          aria-valuetext={`${formatDuration(isActive ? time : 0)} sur ${formatDuration(clip.durationSec)}`}
          onPointerDown={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            controls.playClip(clip);
            controls.seekRatio((e.clientX - rect.left) / rect.width);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") controls.seekRatio(progress + 0.05);
            if (e.key === "ArrowLeft") controls.seekRatio(progress - 0.05);
          }}
        >
          <defs>
            <clipPath id={`${uid}-progress`}>
              <rect x="0" y="0" width={progress * W} height={H} />
            </clipPath>
            <linearGradient id={`${uid}-fill`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={tone.wave} stopOpacity="1" />
              <stop offset="50%" stopColor={tone.wave} stopOpacity="0.55" />
              <stop offset="100%" stopColor={tone.wave} stopOpacity="1" />
            </linearGradient>
          </defs>

          {/* Grille du moniteur */}
          {[0.25, 0.5, 0.75].map((r) => (
            <line
              key={r}
              x1={W * r}
              y1="6"
              x2={W * r}
              y2={H - 6}
              stroke="rgba(255,255,255,0.07)"
              strokeWidth="1"
            />
          ))}
          <line x1="0" y1={mid} x2={W} y2={mid} stroke={tone.grid} strokeWidth="1" />

          {/* Barres — état de base */}
          <g fill={tone.waveSoft} opacity="0.65">
            {clip.peaks.map((p, i) => {
              const h = Math.max(1.2, p * (H - 26));
              return <rect key={i} x={i * step} y={mid - h / 2} width={barW} height={h} rx="0.9" />;
            })}
          </g>

          {/* Barres — partie lue */}
          <g fill={`url(#${uid}-fill)`} clipPath={`url(#${uid}-progress)`}>
            {clip.peaks.map((p, i) => {
              const h = Math.max(1.2, p * (H - 26));
              return <rect key={i} x={i * step} y={mid - h / 2} width={barW} height={h} rx="0.9" />;
            })}
          </g>

          {/* Curseur */}
          {isActive ? (
            <g>
              <line
                x1={progress * W}
                y1="2"
                x2={progress * W}
                y2={H - 2}
                stroke="#FFF3D6"
                strokeWidth="1.4"
              />
              <circle cx={progress * W} cy="2" r="2.6" fill="#FFF3D6" />
            </g>
          ) : null}
        </svg>
      </div>

      <div className="flex flex-wrap items-center gap-2 px-3 pb-3 pt-1">
        <button
          type="button"
          onClick={() => controls.toggle(clip)}
          aria-label={isPlaying ? "Arrêter l'enregistrement" : "Écouter l'enregistrement"}
          aria-pressed={isPlaying}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-[#F3E7CF] text-[#1A1206] shadow-[0_2px_10px_rgba(0,0,0,0.4)] transition-transform hover:scale-[1.04] active:scale-95"
        >
          {isPlaying ? (
            <Pause className="size-4" fill="currentColor" aria-hidden />
          ) : (
            <Play className="ml-0.5 size-4" fill="currentColor" aria-hidden />
          )}
        </button>

        <span className="font-mono text-[11px] tabular-nums text-white/80">
          {formatDuration(isActive ? time : 0)}
          <span className="text-white/35"> / {formatDuration(clip.durationSec)}</span>
        </span>

        <div className="ml-auto flex items-center gap-1 rounded-full bg-white/5 p-0.5">
          {RATES.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => controls.setRate(r)}
              aria-pressed={controls.rate === r}
              className={cn(
                "rounded-full px-2 py-1 font-mono text-[10px] transition-colors",
                controls.rate === r ? "bg-white/15 text-white" : "text-white/55 hover:text-white",
              )}
            >
              {r === 1 ? "1×" : `${r}×`}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => controls.setLoop(!controls.loop)}
          aria-pressed={controls.loop}
          className={cn(
            "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-medium transition-colors",
            controls.loop ? "bg-[#5FD3C4]/15 text-[#8CE6DA]" : "bg-white/5 text-white/55 hover:text-white",
          )}
        >
          <Repeat2 className="size-3" aria-hidden />
          Boucle
        </button>

        <span className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2 py-1 text-[10px] text-white/50">
          <Waves className="size-3" aria-hidden />
          {clip.kind === "heart" ? "Cœur" : "Poumon"}
        </span>
      </div>
    </div>
  );
}
