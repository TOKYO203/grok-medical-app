export type ExperiencePreferences = {
  sounds: boolean;
  haptics: boolean;
  enhancedMotion: boolean;
  /** Volume des sons, de 0 (muet) à 1 (maximum). */
  volume: number;
};

export type ExperienceCue =
  | "start"
  | "correct"
  | "incorrect"
  | "complete"
  | "badge"
  | "premium";

export type AudioTestResult = "played" | "blocked" | "unsupported";

const STORAGE_KEY = "optimus-experience-v1";
const CHANGE_EVENT = "optimus:experience-preferences";
const FOCUS_CHANGE_EVENT = "optimus:focus-ambience";
const FOCUS_INTERVAL_MS = 12_000;

export const DEFAULT_EXPERIENCE_PREFERENCES: ExperiencePreferences = {
  sounds: true,
  haptics: true,
  enhancedMotion: true,
  volume: 0.7,
};

let audioContext: AudioContext | null = null;
let focusActive = false;
let focusTimer: ReturnType<typeof setInterval> | null = null;
let focusMaster: GainNode | null = null;
let focusPhraseIndex = 0;

/*
 * Le navigateur peut bloquer un AudioContext créé hors interaction (Chrome
 * notamment). On retient le premier geste utilisateur : tant qu'il n'a pas eu
 * lieu, un cue émis au chargement est simplement ignoré, au lieu de produire un
 * `resume()` rejeté et un avertissement console. Le bouton « Tester le son »
 * reste l'action explicite qui débloque le contexte.
 */
let interactionSeen = false;
if (typeof window !== "undefined") {
  const markInteraction = () => {
    interactionSeen = true;
  };
  window.addEventListener("pointerdown", markInteraction, { once: true, passive: true });
  window.addEventListener("keydown", markInteraction, { once: true });
}

const FOCUS_CHORDS = [
  [220, 329.63, 440],
  [196, 293.66, 392],
  [174.61, 261.63, 349.23],
] as const;

/** Ramène une valeur quelconque dans l'intervalle [0, 1]. */
export function clampVolume(value: unknown): number {
  if (value === null || value === undefined) return DEFAULT_EXPERIENCE_PREFERENCES.volume;
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_EXPERIENCE_PREFERENCES.volume;
  return Math.min(1, Math.max(0, numeric));
}

/**
 * Compatibilité des sauvegardes existantes : les premières versions de
 * `optimus-experience-v1` ne contenaient pas `volume`. On complète les champs
 * manquants au lieu de réinitialiser les préférences de l'utilisateur.
 */
export function normalizeExperiencePreferences(
  parsed?: Partial<ExperiencePreferences> | null,
): ExperiencePreferences {
  return {
    sounds:
      typeof parsed?.sounds === "boolean" ? parsed.sounds : DEFAULT_EXPERIENCE_PREFERENCES.sounds,
    haptics:
      typeof parsed?.haptics === "boolean"
        ? parsed.haptics
        : DEFAULT_EXPERIENCE_PREFERENCES.haptics,
    enhancedMotion:
      typeof parsed?.enhancedMotion === "boolean"
        ? parsed.enhancedMotion
        : DEFAULT_EXPERIENCE_PREFERENCES.enhancedMotion,
    volume: clampVolume(parsed?.volume),
  };
}

export function readExperiencePreferences(): ExperiencePreferences {
  if (typeof window === "undefined") return DEFAULT_EXPERIENCE_PREFERENCES;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (!stored) return DEFAULT_EXPERIENCE_PREFERENCES;
    const parsed = JSON.parse(stored) as Partial<ExperiencePreferences>;
    return normalizeExperiencePreferences(parsed);
  } catch {
    return DEFAULT_EXPERIENCE_PREFERENCES;
  }
}

export function writeExperiencePreferences(next: ExperiencePreferences) {
  if (typeof window === "undefined") return;
  const normalized = normalizeExperiencePreferences(next);
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: normalized }));
}

export function subscribeExperiencePreferences(
  listener: (preferences: ExperiencePreferences) => void,
) {
  if (typeof window === "undefined") return () => undefined;

  const refresh = () => listener(readExperiencePreferences());
  const onCustom = (event: Event) => {
    const detail = (event as CustomEvent<ExperiencePreferences>).detail;
    listener(detail ?? readExperiencePreferences());
  };

  window.addEventListener("storage", refresh);
  window.addEventListener(CHANGE_EVENT, onCustom);
  return () => {
    window.removeEventListener("storage", refresh);
    window.removeEventListener(CHANGE_EVENT, onCustom);
  };
}

function getAudioContext() {
  if (typeof window === "undefined") return null;
  const AudioContextCtor =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextCtor) return null;
  if (!audioContext) audioContext = new AudioContextCtor();
  return audioContext;
}

function hasUserActivation(): boolean {
  if (interactionSeen) return true;
  if (typeof navigator === "undefined") return false;
  const activation = (
    navigator as Navigator & { userActivation?: { hasBeenActive?: boolean } }
  ).userActivation;
  return Boolean(activation?.hasBeenActive);
}

function playNote(
  context: AudioContext,
  frequency: number,
  offsetSeconds: number,
  durationSeconds: number,
  peakGain: number,
  type: OscillatorType = "sine",
  destination: AudioNode = context.destination,
) {
  const now = context.currentTime + offsetSeconds;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.018);
  // SUSTAIN : on maintient peakGain jusqu'à 60 % de la durée, puis release.
  // Sans ce plateau, la note s'effondrait dès les 18 ms d'attaque et le son
  // paraissait "trop court" quelle que soit durationSeconds.
  gain.gain.setValueAtTime(peakGain, now + durationSeconds * 0.6);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSeconds);
  oscillator.connect(gain);
  gain.connect(destination);
  oscillator.start(now);
  oscillator.stop(now + durationSeconds + 0.02);
}

/** Sortie commune de tous les cues : applique le volume mémorisé. */
function createCueOutput(context: AudioContext, volume: number): GainNode | null {
  const level = clampVolume(volume);
  if (level <= 0) return null;
  const master = context.createGain();
  master.gain.setValueAtTime(level, context.currentTime);
  master.connect(context.destination);
  return master;
}

function playCueSound(cue: ExperienceCue, volume: number) {
  const context = getAudioContext();
  if (!context) return;

  if (context.state === "suspended") {
    // Hors interaction, on ne force rien : le navigateur refuserait et
    // lirait un avertissement. Le cue est simplement ignoré.
    if (!hasUserActivation()) return;
    void context.resume().catch(() => undefined);
  }

  const output = createCueOutput(context, volume);
  if (!output) return;

  switch (cue) {
    case "start":
      playNote(context, 392, 0, 0.12, 0.03, "sine", output);
      playNote(context, 523.25, 0.06, 0.14, 0.03, "sine", output);
      break;
    case "correct":
      playNote(context, 523.25, 0, 0.11, 0.045, "sine", output);
      playNote(context, 659.25, 0.07, 0.13, 0.04, "sine", output);
      break;
    case "incorrect":
      playNote(context, 246.94, 0, 0.16, 0.035, "triangle", output);
      playNote(context, 196, 0.07, 0.16, 0.025, "triangle", output);
      break;
    case "complete":
      playNote(context, 392, 0, 0.16, 0.035, "sine", output);
      playNote(context, 523.25, 0.08, 0.18, 0.04, "sine", output);
      playNote(context, 659.25, 0.17, 0.22, 0.045, "sine", output);
      break;
    case "badge":
      playNote(context, 659.25, 0, 0.14, 0.035, "sine", output);
      playNote(context, 783.99, 0.09, 0.18, 0.04, "sine", output);
      break;
    case "premium":
      playNote(context, 440, 0, 0.15, 0.03, "sine", output);
      playNote(context, 554.37, 0.08, 0.18, 0.035, "sine", output);
      playNote(context, 659.25, 0.16, 0.22, 0.04, "sine", output);
      break;
  }

  // Laisse les oscillateurs finir, puis libère la sortie.
  setTimeout(() => output.disconnect(), 1_200);
}

function playTestChime(context: AudioContext, volume: number) {
  const output = createCueOutput(context, volume);
  if (!output) return;
  playNote(context, 523.25, 0, 0.12, 0.05, "sine", output);
  playNote(context, 659.25, 0.1, 0.14, 0.045, "sine", output);
  setTimeout(() => output.disconnect(), 1_200);
}

/**
 * Test explicite du son (bouton « Tester le son ») : doit être appelé depuis un
 * geste utilisateur. Ne lève jamais d'exception ; renvoie un état que l'UI peut
 * annoncer.
 */
export async function testExperienceSound(
  volume = readExperiencePreferences().volume,
): Promise<AudioTestResult> {
  const context = getAudioContext();
  if (!context) return "unsupported";

  try {
    if (context.state === "suspended") await context.resume();
  } catch {
    return "blocked";
  }
  if (context.state !== "running") return "blocked";

  playTestChime(context, volume);
  return "played";
}

function playCueHaptic(cue: ExperienceCue) {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  switch (cue) {
    case "start":
      // Pas de vibration à l'arrivée sur le lecteur : seuls les résultats et
      // les étapes méritent un retour tactile.
      break;
    case "correct":
      navigator.vibrate(12);
      break;
    case "incorrect":
      navigator.vibrate([18, 32, 18]);
      break;
    case "complete":
    case "badge":
      navigator.vibrate([14, 38, 22]);
      break;
    case "premium":
      navigator.vibrate([16, 28, 16, 28, 24]);
      break;
  }
}

export function emitExperienceFeedback(
  cue: ExperienceCue,
  preferences = readExperiencePreferences(),
) {
  if (preferences.sounds) playCueSound(cue, preferences.volume);
  if (preferences.haptics) playCueHaptic(cue);
}

function notifyFocusAmbience() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(FOCUS_CHANGE_EVENT, { detail: focusActive }));
}

function playFocusPhrase(context: AudioContext, destination: AudioNode) {
  const chord = FOCUS_CHORDS[focusPhraseIndex % FOCUS_CHORDS.length];
  focusPhraseIndex += 1;
  chord.forEach((frequency, index) => {
    playNote(context, frequency, index * 0.72, 6.0, 0.20, "sine", destination);
  });
}

function stopWhenBackgrounded() {
  if (typeof document !== "undefined" && document.hidden) stopFocusAmbience();
}

function stopOnPageHide() {
  stopFocusAmbience();
}

export function isFocusAmbienceActive() {
  return focusActive;
}

export function subscribeFocusAmbience(listener: (active: boolean) => void) {
  if (typeof window === "undefined") return () => undefined;
  const onChange = (event: Event) => {
    listener(Boolean((event as CustomEvent<boolean>).detail));
  };
  window.addEventListener(FOCUS_CHANGE_EVENT, onChange);
  return () => window.removeEventListener(FOCUS_CHANGE_EVENT, onChange);
}

export async function startFocusAmbience(): Promise<boolean> {
  if (focusActive) return true;
  const context = getAudioContext();
  if (!context) return false;

  try {
    if (context.state === "suspended") await context.resume();
    const master = context.createGain();
    // Gain DIRECT (pas de ramp progressif) : l'ancien ramp rendait la 1re note
    // inaudible. Le volume mémorisé s'applique à l'ambiance comme aux cues.
    master.gain.setValueAtTime(
      clampVolume(readExperiencePreferences().volume),
      context.currentTime,
    );
    master.connect(context.destination);
    focusMaster = master;
    focusActive = true;
    focusPhraseIndex = 0;
    playFocusPhrase(context, master);
    focusTimer = setInterval(() => {
      if (focusMaster) playFocusPhrase(context, focusMaster);
    }, FOCUS_INTERVAL_MS);
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", stopWhenBackgrounded);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("pagehide", stopOnPageHide);
    }
    notifyFocusAmbience();
    return true;
  } catch {
    stopFocusAmbience();
    return false;
  }
}

export function stopFocusAmbience() {
  if (focusTimer) clearInterval(focusTimer);
  focusTimer = null;
  focusActive = false;

  if (typeof document !== "undefined") {
    document.removeEventListener("visibilitychange", stopWhenBackgrounded);
  }
  if (typeof window !== "undefined") {
    window.removeEventListener("pagehide", stopOnPageHide);
  }

  const master = focusMaster;
  focusMaster = null;
  if (master && audioContext) {
    const now = audioContext.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(0.0001, now, 0.08);
    setTimeout(() => master.disconnect(), 500);
  }
  notifyFocusAmbience();
}
