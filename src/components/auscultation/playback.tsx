import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { RecordingClip } from "@/lib/auscultation/recordings";
import { stop as stopSynth } from "@/lib/auscultation/engine";

/**
 * Lecture des enregistrements réels — instance audio UNIQUE partagée par la
 * page (studio + cartes + fiche), pour qu'un seul son joue à la fois.
 *
 * Deux contextes volontairement séparés :
 *  · ControlsContext : change au play/pause, au changement de son, de vitesse
 *    ou de boucle → re-render rare ;
 *  · TimeContext    : change à chaque frame pendant la lecture → seuls la
 *    forme d'onde et le curseur s'y abonnent, pas les 20 cartes.
 */

type Controls = {
  activeId: string | null;
  playing: boolean;
  rate: number;
  loop: boolean;
  duration: number;
  toggle: (clip: RecordingClip) => void;
  pause: () => void;
  playClip: (clip: RecordingClip) => void;
  seekRatio: (ratio: number) => void;
  setRate: (rate: number) => void;
  setLoop: (loop: boolean) => void;
};

type TimeState = { time: number; duration: number };

const ControlsContext = createContext<Controls | null>(null);
const TimeContext = createContext<TimeState>({ time: 0, duration: 0 });

const RATES = [1, 0.75, 0.5] as const;
export { RATES };

export function AuscultationPlaybackProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [rate, setRateState] = useState(1);
  const [loop, setLoopState] = useState(true);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);

  // L'élément <audio> est créé après le montage : aucun accès à `Audio` au
  // rendu serveur.
  useEffect(() => {
    const audio = new Audio();
    audio.preload = "auto";
    audioRef.current = audio;

    const onLoaded = () => setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onEnded = () => {
      setPlaying(false);
      setTime(audio.duration || 0);
    };
    const onError = () => setPlaying(false);

    audio.addEventListener("loadedmetadata", onLoaded);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);

    return () => {
      audio.pause();
      audio.removeEventListener("loadedmetadata", onLoaded);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
      audio.src = "";
      audioRef.current = null;
    };
  }, []);

  // Progression fluide (≈60 fps) pendant la lecture, sans re-render du reste.
  useEffect(() => {
    if (!playing) return;
    const audio = audioRef.current;
    if (!audio) return;
    let raf = 0;
    const tick = () => {
      setTime(audio.currentTime);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const playClip = useCallback(
    (clip: RecordingClip) => {
      const audio = audioRef.current;
      if (!audio) return;
      // Coupe la synthèse : une seule source sonore à la fois.
      stopSynth();
      const current = audio.getAttribute("src");
      if (current !== clip.file) {
        audio.src = clip.file;
        audio.currentTime = 0;
        setTime(0);
        setDuration(clip.durationSec);
      }
      audio.playbackRate = rate;
      audio.loop = loop;
      audio.volume = 0.95;
      setActiveId(clip.id);
      void audio.play().catch(() => setPlaying(false));
    },
    [loop, rate],
  );

  const pause = useCallback(() => {
    audioRef.current?.pause();
  }, []);

  const toggle = useCallback(
    (clip: RecordingClip) => {
      const audio = audioRef.current;
      if (!audio) return;
      if (activeId === clip.id && playing) {
        audio.pause();
        return;
      }
      if (activeId === clip.id && audio.src && audio.currentTime > 0 && audio.paused) {
        stopSynth();
        audio.playbackRate = rate;
        audio.loop = loop;
        void audio.play().catch(() => setPlaying(false));
        return;
      }
      playClip(clip);
    },
    [activeId, loop, playClip, playing, rate],
  );

  const seekRatio = useCallback(
    (ratio: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      const total = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration;
      if (!total) return;
      audio.currentTime = Math.max(0, Math.min(1, ratio)) * total;
      setTime(audio.currentTime);
    },
    [duration],
  );

  const setRate = useCallback((next: number) => {
    setRateState(next);
    const audio = audioRef.current;
    if (audio) audio.playbackRate = next;
  }, []);

  const setLoop = useCallback((next: boolean) => {
    setLoopState(next);
    const audio = audioRef.current;
    if (audio) audio.loop = next;
  }, []);

  // Change la vitesse / la boucle pendant la lecture → applique aussitôt.
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.playbackRate = rate;
  }, [rate]);
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.loop = loop;
  }, [loop]);

  const controls = useMemo<Controls>(
    () => ({
      activeId,
      playing,
      rate,
      loop,
      duration,
      toggle,
      pause,
      playClip,
      seekRatio,
      setRate,
      setLoop,
    }),
    [activeId, duration, loop, pause, playClip, playing, rate, seekRatio, setLoop, setRate, toggle],
  );

  const timeValue = useMemo(() => ({ time, duration }), [time, duration]);

  return (
    <ControlsContext.Provider value={controls}>
      <TimeContext.Provider value={timeValue}>{children}</TimeContext.Provider>
    </ControlsContext.Provider>
  );
}

export function usePlaybackControls(): Controls {
  const ctx = useContext(ControlsContext);
  if (!ctx) throw new Error("usePlaybackControls doit être utilisé sous AuscultationPlaybackProvider");
  return ctx;
}

export function usePlaybackTime(): TimeState {
  return useContext(TimeContext);
}
