import { useEffect, useState, type ReactNode } from "react";
import {
  Headphones,
  Music2,
  Play,
  Sparkles,
  Volume2,
  VolumeX,
  Zap,
  ZapOff,
} from "lucide-react";
import {
  emitExperienceFeedback,
  isFocusAmbienceActive,
  startFocusAmbience,
  stopFocusAmbience,
  subscribeFocusAmbience,
  testExperienceSound,
  type AudioTestResult,
} from "@/lib/experience-feedback";
import { useExperiencePreferences } from "@/lib/use-experience-preferences";
import { cn } from "@/lib/utils";

function useFocusAmbience() {
  const [active, setActive] = useState(false);

  useEffect(() => {
    setActive(isFocusAmbienceActive());
    return subscribeFocusAmbience(setActive);
  }, []);

  const toggle = async () => {
    if (isFocusAmbienceActive()) {
      stopFocusAmbience();
      return;
    }
    await startFocusAmbience();
    setActive(isFocusAmbienceActive());
  };

  return { active, toggle };
}

export function ExperienceControls({ compact = false, leading }: { compact?: boolean; leading?: ReactNode }) {
  const { preferences, update } = useExperiencePreferences();
  const focus = useFocusAmbience();
  const [testState, setTestState] = useState<"idle" | AudioTestResult | "silent">("idle");

  const volumePercent = Math.round(preferences.volume * 100);

  const runSoundTest = async () => {
    if (preferences.volume <= 0) {
      setTestState("silent");
      return;
    }
    setTestState("idle");
    const result = await testExperienceSound(preferences.volume);
    setTestState(result);
  };

  const toggleSounds = () => {
    const enabled = !preferences.sounds;
    update({ sounds: enabled });
    if (enabled) {
      emitExperienceFeedback("correct", { ...preferences, sounds: true, haptics: false });
    }
  };

  const toggleHaptics = () => {
    const enabled = !preferences.haptics;
    update({ haptics: enabled });
    if (enabled) {
      emitExperienceFeedback("correct", { ...preferences, sounds: false, haptics: true });
    }
  };

  if (compact) {
    return (
      <div
        className="flex w-fit items-center gap-0.5 rounded-[var(--radius-md)] bg-secondary p-1 shadow-[var(--shadow-border)]"
        aria-label="Préférences sensorielles"
      >
        {leading}
        <CompactToggle
          pressed={preferences.sounds}
          title={preferences.sounds ? "Désactiver les sons" : "Activer les sons"}
          onClick={toggleSounds}
        >
          {preferences.sounds ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
        </CompactToggle>
        <CompactToggle
          pressed={preferences.haptics}
          title={preferences.haptics ? "Désactiver les vibrations" : "Activer les vibrations"}
          onClick={toggleHaptics}
        >
          {preferences.haptics ? <Zap className="size-4" /> : <ZapOff className="size-4" />}
        </CompactToggle>
        <CompactToggle
          pressed={preferences.enhancedMotion}
          title={
            preferences.enhancedMotion ? "Réduire les animations" : "Activer les animations enrichies"
          }
          onClick={() => update({ enhancedMotion: !preferences.enhancedMotion })}
        >
          <Sparkles className="size-4" />
        </CompactToggle>
        <CompactToggle
          pressed={focus.active}
          title={focus.active ? "Arrêter l’ambiance focus" : "Démarrer l’ambiance focus"}
          onClick={() => void focus.toggle()}
        >
          {focus.active ? <Music2 className="size-4" /> : <Headphones className="size-4" />}
        </CompactToggle>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2" aria-label="Préférences sensorielles">
        <SettingToggle
          icon={preferences.sounds ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
          label="Sons pédagogiques"
          detail="Début de session, résultat révélé et fin de session"
          pressed={preferences.sounds}
          onClick={toggleSounds}
        />
        <SettingToggle
          icon={preferences.haptics ? <Zap className="size-5" /> : <ZapOff className="size-5" />}
          label="Vibrations"
          detail="Retours tactiles courts sur mobile"
          pressed={preferences.haptics}
          onClick={toggleHaptics}
        />
        <SettingToggle
          icon={<Sparkles className="size-5" />}
          label="Animations enrichies"
          detail="Transitions, glow et célébrations discrètes"
          pressed={preferences.enhancedMotion}
          onClick={() => update({ enhancedMotion: !preferences.enhancedMotion })}
        />
        <SettingToggle
          icon={focus.active ? <Music2 className="size-5" /> : <Headphones className="size-5" />}
          label="Ambiance focus"
          detail="Nappe calme, uniquement pour cette session"
          pressed={focus.active}
          onClick={() => void focus.toggle()}
        />
      </div>

      <div className="rounded-[var(--radius-lg)] bg-card p-3 shadow-[var(--shadow-border)]">
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="experience-volume" className="text-sm font-medium text-fg">
            Volume des sons
          </label>
          <output
            htmlFor="experience-volume"
            className="font-mono text-xs tabular-nums text-muted"
          >
            {volumePercent} %
          </output>
        </div>
        <input
          id="experience-volume"
          type="range"
          min={0}
          max={100}
          step={5}
          value={volumePercent}
          onChange={(event) => update({ volume: Number(event.target.value) / 100 })}
          aria-valuetext={`${volumePercent} %`}
          className="mt-2 h-2 w-full cursor-pointer accent-[var(--app-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70"
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void runSoundTest()}
            className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-md)] bg-secondary px-3 text-xs font-medium text-fg shadow-[var(--shadow-border)] transition-colors hover:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70"
          >
            <Play className="size-3.5" aria-hidden />
            Tester le son
          </button>
          <p className="text-xs leading-relaxed text-muted" role="status" aria-live="polite">
            {testState === "played"
              ? "Son joué."
              : testState === "blocked"
                ? "Le navigateur a bloqué l’audio : touche à nouveau le bouton pour l’autoriser."
                : testState === "unsupported"
                  ? "Audio non disponible sur cet appareil."
                  : testState === "silent"
                    ? "Volume à 0 % : monte le volume pour entendre le son."
                    : "Le son est facultatif : le résultat reste lisible sans audio ni vibration."}
          </p>
        </div>
      </div>
    </div>
  );
}

function CompactToggle({
  pressed,
  title,
  onClick,
  children,
}: {
  pressed: boolean;
  title: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={title}
      title={title}
      onClick={onClick}
      className={cn(
        "flex size-9 items-center justify-center rounded-[10px] text-muted transition-[background-color,color,transform] active:scale-95",
        pressed && "bg-primary-soft text-primary",
      )}
    >
      {children}
    </button>
  );
}

function SettingToggle({
  icon,
  label,
  detail,
  pressed,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  detail: string;
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "flex min-h-20 items-center gap-3 rounded-[var(--radius-lg)] p-3 text-left shadow-[var(--shadow-border)] transition-[background-color,transform,box-shadow] active:scale-[0.99]",
        pressed ? "bg-primary-soft" : "bg-secondary",
      )}
    >
      <span
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-full",
          pressed ? "bg-primary text-primary-fg" : "bg-card text-muted",
        )}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-fg">{label}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-muted">{detail}</span>
      </span>
      <span
        className={cn(
          "h-5 w-9 shrink-0 rounded-full p-0.5 transition-colors",
          pressed ? "bg-primary" : "bg-border-strong",
        )}
        aria-hidden="true"
      >
        <span
          className={cn(
            "block size-4 rounded-full bg-white transition-transform",
            pressed && "translate-x-4",
          )}
        />
      </span>
    </button>
  );
}
