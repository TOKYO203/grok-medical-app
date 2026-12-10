import { Sparkles } from "lucide-react";
import { levelInfo } from "@/core/scoring";
import { useOptimus } from "@/state/store";

export function LevelBar() {
  const xp = useOptimus((s) => s.xp);
  const lvl = levelInfo(xp);
  /**
   * L4-5 — au niveau 100, `levelInfo` renvoie un palier d'un seul point
   * (`span = 1`) : « X / 1 XP » n'a plus de sens. On annonce le plafond.
   */
  const atMaxLevel = lvl.level >= 100;
  return (
    <div className="mt-4 rounded-[var(--radius-lg)] bg-card p-4 shadow-[var(--shadow-border)]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-full bg-primary-soft">
            <Sparkles className="size-4 text-primary" aria-hidden />
          </span>
          <div>
            <p className="optimus-kicker text-[11px] font-medium uppercase tracking-[0.14em]">
              Niveau {lvl.level}
            </p>
            <p className="text-sm font-medium">{lvl.title}</p>
          </div>
        </div>
        <span className="text-[11px] text-subtle">
          {atMaxLevel ? "Niveau maximum" : `${lvl.xpInto} / ${lvl.xpForNext} XP`}
        </span>
      </div>
      <div
        className="mt-3 h-1.5 overflow-hidden rounded-full bg-secondary"
        role="progressbar"
        aria-label={
          atMaxLevel ? "Niveau maximum atteint" : "Progression vers le niveau suivant"
        }
        aria-valuenow={lvl.progress}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuetext={
          atMaxLevel ? "Niveau maximum" : `${lvl.xpInto} sur ${lvl.xpForNext} XP`
        }
      >
        <div
          className="h-full bg-primary transition-all duration-500"
          style={{ width: `${lvl.progress}%` }}
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
