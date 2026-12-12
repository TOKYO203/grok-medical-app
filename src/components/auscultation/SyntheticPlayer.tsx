import { MonitorControls } from "./MonitorControls";
import { PhonoSVG } from "./PhonoSVG";
import { useMonitorPlayhead } from "@/lib/auscultation/useMonitorPlayhead";
import type { PhonoCycle } from "@/lib/auscultation/phonocardiogram";

/**
 * Lecteur du moteur de synthèse (fiches sans enregistrement réel).
 * Le panneau porte explicitement la mention « simulation » : l'étudiant ne
 * doit jamais confondre un son fabriqué avec l'auscultation d'un patient.
 */
export function SyntheticPlayer({
  cycle,
  playing,
  rate,
  disabled,
  onToggle,
  onRate,
}: {
  cycle: PhonoCycle;
  playing: boolean;
  rate: number;
  disabled?: boolean;
  onToggle: () => void;
  onRate: (rate: number) => void;
}) {
  const playhead = useMonitorPlayhead(cycle.durationSec, playing, rate);

  return (
    <div
      className="relative overflow-hidden rounded-[var(--radius-md)] border border-white/10 text-white"
      style={{ background: "linear-gradient(160deg,#0A0D12 0%,#10161F 60%,#0C1117 100%)" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-3">
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-300/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-amber-200">
          <span className="size-1.5 rounded-full bg-amber-300" aria-hidden />
          Simulation sonore
        </span>
        <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-white/40">
          Moteur Web Audio
        </span>
      </div>

      <div className="mt-2 px-2">
        <div className="overflow-hidden rounded-[var(--radius-sm)] bg-black">
          <PhonoSVG cycle={cycle} playheadSec={playing ? playhead : undefined} height={188} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 px-3 pb-3 pt-2">
        <MonitorControls
          playing={playing}
          rate={rate}
          onTogglePlay={onToggle}
          onRateChange={onRate}
          disabled={disabled}
        />
        <p className="ml-auto text-[10px] leading-snug text-white/40">
          Pas un enregistrement patient
        </p>
      </div>

      {disabled ? (
        <p
          className="border-t border-white/10 px-3 py-2 text-[11px] leading-relaxed text-white/70"
          role="status"
          data-audio-fallback="synthesis-unsupported"
        >
          Votre navigateur ne prend pas en charge la synthèse audio — ouvrez un enregistrement réel
          pour écouter.
        </p>
      ) : null}
    </div>
  );
}
