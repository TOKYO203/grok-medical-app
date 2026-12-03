import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Maximize2, Minimize2 } from "lucide-react";
import { useEcgBeep } from "@/lib/ecg/useEcgBeep";
import type { SoundType } from "@/lib/ecg/sounds";
import type { EcgDeformation } from "@/lib/ecg/deformation";
import { cyclePathMm, multiCyclePathMm } from "@/lib/ecg/waveform";
import {
  ECG_GAIN_REDUCED,
  ECG_GAIN_STEPS,
  ECG_NORMS,
  ECG_SWEEP_SECONDS,
} from "@/core/ecg";

/* ═══════════════════════════════════════════════════════════════════════
   Moniteur ECG 12 dérivations — « viewBox natif » en millimètres
   ───────────────────────────────────────────────────────────────────────
   1 unité de viewBox = 1 mm de papier : 25 mm/s en abscisse, N mm/mV en
   ordonnée (N = gain courant). La grille est donc un vrai quadrillage
   1 mm / 5 mm.

   Un SEUL cycle cardiaque est généré par dérivation, puis répété via des
   `<use>` décalés d'une largeur de cycle (périodicité du rythme) ; le
   défilement n'est qu'un `translate` de groupe, appliqué hors React
   (aucun re-render par frame). Les dérivations frontales sont dérivées de
   DI et DII par la loi d'Einthoven (cf. waveform.ts).

   Convention QA : attributs `data-ecg-*` sur le DOM (cf. README.md).
   ═══════════════════════════════════════════════════════════════════════ */

const MM_PER_SEC = ECG_NORMS.paperSpeedMmPerSec; // 25 mm/s
const SWEEP = ECG_SWEEP_SECONDS; // 4 s visibles
const TRACE_MM = SWEEP * MM_PER_SEC; // 100 mm de tracé par colonne

/**
 * Colonne gauche :
 *  - mode MONITEUR (défaut) : 6 dérivations frontales + pléthysmogramme, comme
 *    un scope de réanimation ;
 *  - mode PAPIER : les 6 dérivations frontales seules (12 dérivations réelles),
 *    sur 6 lignes plus hautes — les QRS amples ne chevauchent plus la ligne
 *    voisine, et le pléthysmogramme (qui n'existe pas sur un ECG imprimé)
 *    disparaît.
 */
const PAPER_LEFT_LEADS = ["I", "II", "III", "aVR", "aVL", "aVF"] as const;
const MONITOR_LEFT_LEADS = [...PAPER_LEFT_LEADS, "PLETH"] as const;
const RIGHT_LEADS = ["V1", "V2", "V3", "V4", "V5", "V6"] as const;

// Mise en page « papier » (mm).
const PAD_X = 4;
const PAD_TOP = 10;
const PAD_BOTTOM = 4;
const LABEL_MM = 11;
const COL_W = LABEL_MM + TRACE_MM;
const COL_GAP = 6;
const PANEL_W = 34;
// 144 mm de haut : 6 lignes de 24 mm en mode papier (QRS amples sans
// chevauchement) et 7 lignes de ~20,6 mm en mode moniteur.
const INNER_H = 144;
const VIEW_W = PAD_X * 2 + COL_W * 2 + COL_GAP * 2 + PANEL_W; // 296 mm
const VIEW_H = PAD_TOP + INNER_H + PAD_BOTTOM; // 158 mm
const COL_L = PAD_X;
const TRACE_L = COL_L + LABEL_MM;
const COL_R = PAD_X + COL_W + COL_GAP;
const TRACE_R = COL_R + LABEL_MM;
const PANEL_X = COL_R + COL_W + COL_GAP;

/** Toutes les dérivations générées (le mode papier n'affiche pas PLETH). */
const ALL_LEADS: readonly string[] = [...MONITOR_LEFT_LEADS, ...RIGHT_LEADS];

const C_ECG = "#00ff6a";
const C_PLETH = "#00e5ff";
const C_ALERT = "#ff3355";
const MONO = "ui-monospace,monospace";

/** Durée d'un cycle (bornes identiques à waveform.ts). */
function cycleSeconds(bpm: number) {
  return 60 / Math.max(20, Math.min(240, bpm));
}

/* ═══════════════════════════════════════════════════════════════════════
   Plein écran natif + verrouillage PAYSAGE
   ───────────────────────────────────────────────────────────────────────
   Trois étages, du meilleur au plus dégradé :

   1. `requestFullscreen()` sur la racine du moniteur → vrai plein écran OS
      (l'UI du navigateur disparaît, 100 % de l'écran est au moniteur) ;
   2. `screen.orientation.lock("landscape")` → l'OS fait tourner la page de
      90°, le moniteur remplit l'écran dans le bon sens ;
   3. si (1) ou (2) échoue — navigateur sans API, ou « rotation auto »
      désactivée au niveau du téléphone (Android refuse alors le lock) :
      repli CSS, le cadre est pivoté de 90° et ses dimensions échangées,
      uniquement sur un appareil TACTILE en PORTRAIT. Sur desktop, tout
      est no-op silencieux (les appels sont avalés par try/catch + .catch).

   À la sortie du plein écran (bouton, Échap, geste système) :
   `screen.orientation.unlock()` rend la main au système.
   ═══════════════════════════════════════════════════════════════════════ */

/**
 * `screen.orientation` tel que typé par TypeScript ne déclare pas `lock()`
 * (API seulement implémentée par les moteurs, absente de lib.dom) : on la
 * décrit ici, en optionnel, pour pouvoir tester sa présence à l'exécution.
 */
type OrientationApi = { lock?: (o: "landscape") => Promise<void>; unlock?: () => void };

/** Préfixes webkit (Safari / vieux WebView Android) non déclarés par lib.dom. */
type PrefixedElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
type PrefixedDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

function orientationApi(): OrientationApi | null {
  if (typeof screen === "undefined" || !screen.orientation) return null;
  return screen.orientation as unknown as OrientationApi;
}

/** Élément actuellement en plein écran natif (préfixe webkit inclus). */
function currentFullscreenElement(): Element | null {
  if (typeof document === "undefined") return null;
  const doc = document as PrefixedDocument;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

/** Vrai plein écran OS. `false` si l'API refuse (on garde alors le CSS). */
async function requestNativeFullscreen(el: HTMLElement | null): Promise<boolean> {
  if (!el) return false;
  const node = el as PrefixedElement;
  try {
    if (typeof node.requestFullscreen === "function") await node.requestFullscreen();
    else if (typeof node.webkitRequestFullscreen === "function") await node.webkitRequestFullscreen();
    else return false;
    return true;
  } catch {
    return false; // refus utilisateur, iframe sans allowfullscreen, API coupée
  }
}

async function exitNativeFullscreen(): Promise<void> {
  if (typeof document === "undefined") return;
  const doc = document as PrefixedDocument;
  try {
    if (typeof doc.exitFullscreen === "function") await doc.exitFullscreen();
    else if (typeof doc.webkitExitFullscreen === "function") await doc.webkitExitFullscreen();
  } catch {
    /* déjà sorti du plein écran — rien à faire */
  }
}

/** tente le verrou paysage ; `false` si l'API est absente ou refuse. */
async function lockLandscape(): Promise<boolean> {
  try {
    const api = orientationApi();
    if (!api || typeof api.lock !== "function") return false;
    await api.lock("landscape");
    return true;
  } catch {
    return false; // desktop, iOS, ou verrouillage « rotation auto » Android
  }
}

function unlockOrientation(): void {
  try {
    orientationApi()?.unlock?.();
  } catch {
    /* `unlock()` n'existe pas partout : no-op silencieux */
  }
}

/** Appareil tactile actuellement en portrait (cible du repli rotation). */
function isTouchPortrait(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(pointer: coarse)").matches && window.innerHeight > window.innerWidth;
}

export function EcgMonitor({
  bpm = 75,
  soundType = "bip_normal",
  deformation,
  autoStart = true,
  mmPerSec = ECG_NORMS.paperSpeedMmPerSec,
  initialGain = null,
}: {
  bpm?: number;
  soundType?: SoundType;
  deformation?: EcgDeformation;
  autoStart?: boolean;
  /** Vitesse papier réelle du cas (piège « 50 mm/s ») — 25 mm/s par défaut. */
  mmPerSec?: number;
  /** Gain initial forcé (piège d'étalonnage, ex. 20 mm/mV) — null = auto. */
  initialGain?: number | null;
}) {
  const [playing, setPlaying] = useState(autoStart);
  const [sound, setSound] = useState(false);
  const [full, setFull] = useState(false);
  // Plein écran obtenu nativement par l'API (vs. repli CSS `fixed inset-0`).
  const [nativeFull, setNativeFull] = useState(false);
  // Repli CSS : cadre pivoté de 90° (mobile portrait sans verrou d'orientation).
  const [rotateFallback, setRotateFallback] = useState(false);
  const [gainManual, setGainManual] = useState<number | null>(initialGain);
  const [paperMode, setPaperMode] = useState(false);
  /*
   * Mode papier : un VRAI ECG 12 dérivations (6 frontales + 6 précordiales),
   * sans pléthysmogramme. Colonne gauche à 6 lignes → lignes de 24 mm : le
   * QRS ample (jusqu'à 12,5 mm) ne chevauche plus la ligne voisine.
   */
  const leftLeads = paperMode ? PAPER_LEFT_LEADS : MONITOR_LEFT_LEADS;
  const rowL = INNER_H / leftLeads.length;
  const rowR = INNER_H / RIGHT_LEADS.length;
  // Couleurs dynamiques selon mode papier / moniteur
  const ecgColor = paperMode ? "#161616" : C_ECG;
  const plethColor = paperMode ? "#0a3a6a" : C_PLETH;
  const labelColor = paperMode ? "#161616" : C_ECG;
  const panelColor = paperMode ? "#161616" : C_ECG;
  const subtleLine = paperMode ? "rgba(120,40,40,0.22)" : "rgba(0,255,100,0.05)";
  const dividerColor = paperMode ? "rgba(120,40,40,0.28)" : "rgba(255,255,255,0.08)";
  const cursorColor = paperMode ? "rgba(150,30,30,0.65)" : "rgba(0,255,106,0.45)";
  const [viewport, setViewport] = useState({ w: 1280, h: 800 });

  // Élément passé à `requestFullscreen()` (racine du moniteur).
  const rootRef = useRef<HTMLDivElement | null>(null);
  // Groupes défilants : transform mis à jour hors React (perf).
  const leftScrollRef = useRef<SVGGElement | null>(null);
  const rightScrollRef = useRef<SVGGElement | null>(null);

  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const cid = (lead: string) => `ecgcyc${uid}${lead.replace(/[^a-zA-Z0-9]/g, "")}`;
  const clipL = `ecgclipL${uid}`;
  const clipR = `ecgclipR${uid}`;
  const gridMin = `ecggmin${uid}`;
  const gridMaj = `ecggmaj${uid}`;

  /*
   * Gain : automatique (5 mm/mV sur MOBILE EN PAYSAGE, où les lignes sont
   * courtes) sauf si l'utilisateur a choisi un palier à la main.
   * Plancher volontaire à 5 mm/mV — jamais 2,5 (cf. README).
   */
  const autoReduced = viewport.w < 900 && viewport.w >= viewport.h;
  const gain: number = gainManual ?? (autoReduced ? ECG_GAIN_REDUCED : 10);
  const reduced = gain < 10;

  // Détecte si une déformation multi-cycles est demandée (Wenckebach,
  // Mobitz 2, FA). Dans ce cas, on génère N cycles CONCATÉNÉS dans un seul
  // path ; le <use> répète alors le BLOC, et le pattern se reproduit
  // naturellement (ex. Wenckebach 4:3 → bloc de 3 cycles + 1 P bloquée).
  const needsMultiCycle = useMemo(() => {
    if (!deformation) return false;
    if (deformation.prProgression && deformation.prProgression !== "constant") return true;
    if ((deformation.rrVariability ?? 0) > 0) return true;
    return false;
  }, [deformation]);

  /**
   * Nombre de cycles concaténés en mode multi-cycle : assez pour REMPLIR les
   * 100 mm de la colonne À L'ÉCHELLE VRAIE (25 mm/s). L'ancien réglage
   * (8 cycles puis compression à 100 mm) écrasait l'axe des temps : un bloc
   * de 6,4 s était dessiné sur 4 s, donc la fréquence et les intervalles lus
   * sur la grille étaient faux.
   */
  const multiCyclesCount = Math.max(
    2,
    Math.min(24, Math.ceil(TRACE_MM / ((60 / Math.max(20, Math.min(240, bpm))) * mmPerSec)) + 1),
  );

  // Un cycle (ou un bloc de cycles) par dérivation (mémoïsé).
  const cycles = useMemo(() => {
    const out: Record<string, { d: string; cycleSec: number; widthMm: number }> = {};

    if (needsMultiCycle) {
      for (const lead of ALL_LEADS) {
        const { d, totalWidthMm } = multiCyclePathMm(lead, {
          bpm,
          cycles: multiCyclesCount,
          def: deformation,
          gainMmPerMv: gain,
          mmPerSec,
        });
        out[lead] = {
          d,
          cycleSec: totalWidthMm / mmPerSec,
          widthMm: totalWidthMm,
        };
      }
      return out;
    }

    for (const lead of ALL_LEADS) {
      out[lead] = cyclePathMm(lead, {
        bpm,
        def: deformation,
        gainMmPerMv: gain,
        mmPerSec,
      });
    }
    return out;
  }, [bpm, deformation, gain, mmPerSec, needsMultiCycle, multiCyclesCount]);

  const cycleSec = cycleSeconds(bpm);

  /*
   * Période RÉELLE du motif affiché : la largeur d'un bloc multi-cycle (qui
   * contient N cycles) divisée par la vitesse papier. Utiliser le cycle d'un
   * seul battement (ancien code) faisait « sauter » le tracé à chaque
   * battement sur un Wenckebach ou une FA.
   */
  const patternSec = cycles.II ? cycles.II.widthMm / mmPerSec : cycleSec;

  // Défilement : on ne touche QUE le transform des deux colonnes (aucun re-render).
  useEffect(() => {
    if (!playing) return;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const phase = (((now - start) / 1000) % patternSec) * mmPerSec;
      const tf = `translate(${(-phase).toFixed(3)},0)`;
      leftScrollRef.current?.setAttribute("transform", tf);
      rightScrollRef.current?.setAttribute("transform", tf);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // `full` : le plein écran passe par un PORTAL, ce qui change les nœuds DOM
    // référencés par `leftScrollRef` / `rightScrollRef` → il faut réattacher
    // la boucle de défilement à la nouvelle instance.
  }, [playing, cycleSec, patternSec, full, mmPerSec]);

  useEcgBeep({ enabled: sound && playing, bpm, soundType });

  useEffect(() => {
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      // Paysage atteint (verrou accepté ou rotation manuelle) → le repli
      // CSS n'a plus lieu d'être.
      if (window.innerWidth > window.innerHeight) setRotateFallback(false);
    };
    onResize();
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
    };
  }, []);

  /*
   * `?paper=1` ouvre directement le mode papier : utile pour partager un
   * tracé 12 dérivations lisible (et pour la QA visuelle du rendu papier).
   * Lu APRÈS le montage pour ne pas casser l'hydratation SSR.
   */
  useEffect(() => {
    try {
      if (new URLSearchParams(window.location.search).get("paper") === "1") {
        setPaperMode(true);
      }
    } catch {
      /* URL indisponible : mode moniteur par défaut */
    }
  }, []);

  useEffect(() => {
    if (!full) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [full]);

  /*
   * Entrée en plein écran : fullscreen natif → verrou paysage → repli CSS.
   * L'état `full` est posé D'ABORD (plein écran CSS immédiat) : on a toujours
   * un moniteur plein écran même si l'API native est indisponible ou refusée.
   *
   * L'appel `requestFullscreen()` vit dans un effet (et non dans le handler de
   * clic) : le plein écran s'obtient sur le nœud du PORTAL, qui n'existe
   * qu'après le re-rendu. Reste dans la fenêtre d'activation utilisateur
   * (Chrome ≈ 5 s), donc l'API l'accepte.
   */
  useEffect(() => {
    if (!full) return;
    let cancelled = false;
    void (async () => {
      const native = await requestNativeFullscreen(rootRef.current);
      if (cancelled) return;
      setNativeFull(native);
      // Verrou paysage best-effort (appareils avec gyroscope). ⚠ On ne se fie
      // PAS au retour de la promesse : sur Chrome Android SANS gyroscope,
      // `lock("landscape")` se résout SANS faire tourner l'écran. Le repli
      // rotation est donc décidé sur la GÉOMÉTRIE réelle, dans l'effet suivant.
      if (native) await lockLandscape();
    })();
    return () => {
      cancelled = true;
    };
  }, [full]);

  /*
   * Repli rotation — décision purement GÉOMÉTRIQUE, recalculée à chaque
   * changement de viewport : plein écran actif ET appareil TACTILE dont
   * l'écran est ENCORE en portrait ⇒ le verrou paysage n'a pas tourné
   * l'écran (Chrome Android sans gyroscope) ⇒ on pivote le contenu nous-mêmes.
   * Ni le retour de `screen.orientation.lock()` ni une valeur figée au clic ne
   * sont fiables ; `viewport` suit `resize` + `orientationchange`.
   */
  useEffect(() => {
    setRotateFallback(full && isTouchPortrait());
  }, [full, viewport.w, viewport.h]);

  const exitFullscreen = useCallback(async () => {
    unlockOrientation(); // rend la rotation au système
    setRotateFallback(false);
    setNativeFull(false);
    setFull(false);
    await exitNativeFullscreen();
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (full) void exitFullscreen();
    else setFull(true); // le reste (fullscreen natif, verrou) suit dans l'effet
  }, [full, exitFullscreen]);

  /*
   * Sortie de plein écran décidée par le SYSTÈME (Échap, geste retour,
   * bouton « quitter » du navigateur) : on synchronise l'état React et on
   * libère l'orientation. Rien à faire à l'entrée : `full` est déjà posé.
   */
  useEffect(() => {
    const onFullscreenChange = () => {
      const active = currentFullscreenElement() !== null;
      setNativeFull(active);
      if (active) return;
      unlockOrientation();
      setRotateFallback(false);
      setFull(false);
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    document.addEventListener("webkitfullscreenchange", onFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", onFullscreenChange);
    };
  }, []);

  // Démontage (navigation vers une autre page) pendant le plein écran.
  useEffect(
    () => () => {
      unlockOrientation();
      void exitNativeFullscreen();
    },
    [],
  );

  const leadNode = (lead: string, x: number, yMid: number) => {
    const c = cycles[lead];
    const copies = Math.ceil(TRACE_MM / c.widthMm) + 2;
    const isPleth = lead === "PLETH";
    return (
      <g
        key={lead}
        transform={`translate(${x},${yMid.toFixed(2)})`}
        data-ecg-lead={lead}
        data-ecg-baseline={yMid.toFixed(2)}
        data-ecg-cycle-mm={c.widthMm.toFixed(2)}
      >
        {Array.from({ length: copies }, (_, k) => (
          <use
            key={k}
            href={`#${cid(lead)}`}
            x={(k * c.widthMm).toFixed(2)}
            data-ecg-cycle={k}
            fill="none"
            stroke={isPleth ? plethColor : ecgColor}
            strokeWidth={0.5}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
      </g>
    );
  };

  /*
   * Plein écran : le cadre occupe tout l'écran (`h-screen w-screen`), en
   * colonne, et c'est le SVG qui absorbe la place restante (`flex-1`) —
   * aucun `max-height` résiduel pour brider le tracé.
   *
   * Repli rotation (`rotateFallback`, cf. effet ci-dessus) : le CONTENU est
   * pivoté de 90° autour du CENTRE de l'écran, ses dimensions déjà échangées
   * (100vh × 100vw) ⇒ il recouvre exactement la surface de l'écran.
   * Le pivot s'applique à un conteneur INTERNE, jamais à l'élément plein
   * écran lui-même : la feuille du navigateur impose
   * `:fullscreen { transform: none !important }`, l'élément plein écran ne
   * peut donc ni être redimensionné ni pivoté.
   */
  const rotateStyle: CSSProperties | undefined = rotateFallback
    ? {
        position: "fixed",
        top: "50%",
        left: "50%",
        width: "100vh",
        height: "100vw",
        transform: "translate(-50%, -50%) rotate(90deg)",
        transformOrigin: "center center",
      }
    : undefined;

  /*
   * Le repli rotation s'applique à un CONTENEUR INTERNE, jamais à l'élément
   * plein écran lui-même : la feuille de style du navigateur impose
   * `:fullscreen { position: fixed; inset: 0; width/height: 100%;
   * transform: none !important }` — l'élément plein écran ne peut donc ni
   * être redimensionné ni pivoté. La racine, elle, occupe toujours l'écran ;
   * c'est son contenu qui pivote.
   */
  const innerClass = full ? "relative flex h-full w-full flex-col" : "";

  const monitor = (
    <div
      ref={rootRef}
      data-ecg-monitor=""
      data-ecg-bpm={bpm}
      data-ecg-gain={gain}
      data-ecg-reduced={reduced ? "true" : "false"}
      data-ecg-leads={[...leftLeads, ...RIGHT_LEADS].join(" ")}
      data-ecg-paper={paperMode ? "true" : "false"}
      data-ecg-fullscreen-mode={nativeFull ? "native" : full ? "css" : "off"}
      data-ecg-rotate-fallback={rotateFallback ? "true" : "false"}
      className={
        "overflow-hidden bg-black ring-1 ring-black/60 shadow-[var(--shadow-md)] " +
        (full
          ? "fixed left-0 top-0 z-50 h-screen w-screen rounded-none"
          : "relative rounded-[var(--radius-xl)]")
      }
    >
      <div className={innerClass} style={rotateStyle}>
        {/* En plein écran la barre d'outils est SUPERPOSÉE au tracé (et non
            empilée au-dessus) : le tracé récupère les ~10 % de hauteur qu'elle
            occupait, seul moyen de vraiment remplir l'écran au format papier
            (296 × 140 mm ≈ 2,11:1 vs ~2,16:1 pour un écran de téléphone). */}
        <div
          className={
            "flex shrink-0 items-center gap-2 px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider " +
            (full
              ? "absolute inset-x-0 top-0 z-10 bg-black/75"
              : "border-b border-white/5")
          }
        >
          <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-emerald-400">
            <span className="inline-block size-1.5 animate-pulse rounded-full bg-emerald-400" />
            {paperMode ? "ECG PAPIER" : "MONITOR"}
            <span className="hidden lg:inline"> · 12 DÉRIVATIONS</span>
          </span>
          <span
            data-ecg-gain-label=""
            className={
              "whitespace-nowrap " +
              (reduced ? "font-semibold text-amber-400" : "hidden md:inline text-white/30")
            }
          >
            {mmPerSec} mm/s · {gain} mm/mV
          </span>
          {reduced ? (
            <span
              data-ecg-gain-badge=""
              className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300 ring-1 ring-amber-400/40"
            >
              Gain réduit
            </span>
          ) : null}
          {mmPerSec !== ECG_NORMS.paperSpeedMmPerSec ? (
            <span
              data-ecg-speed-badge=""
              className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300 ring-1 ring-amber-400/40"
            >
              {mmPerSec} mm/s
            </span>
          ) : null}
          <span className="ml-auto flex items-center gap-2">
            <span className="flex items-center rounded-full bg-white/5 p-0.5" data-ecg-gain-toggle="">
              {ECG_GAIN_STEPS.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGainManual(g)}
                  aria-pressed={gain === g}
                  aria-label={`Gain ${g} mm/mV`}
                  data-ecg-set-gain={g}
                  className={
                    "rounded-full px-2 py-0.5 font-mono text-[10px] tabular-nums transition-colors " +
                    (gain === g ? "bg-emerald-400/25 text-emerald-200" : "text-white/45 hover:bg-white/10")
                  }
                >
                  <span className="hidden sm:inline">Gain </span>
                  {g}
                </button>
              ))}
            </span>
            <button
              type="button"
              onClick={() => setPlaying((v) => !v)}
              aria-label={playing ? "Pause" : "Lecture"}
              className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-white/70 hover:bg-white/20"
            >
              {playing ? "❙❙" : "▶"}
            </button>
            <button
              type="button"
              onClick={() => setSound((v) => !v)}
              aria-label={sound ? "Couper le son" : "Activer le son"}
              className={
                "rounded-full px-2 py-0.5 text-[10px] " +
                (sound ? "bg-emerald-400/20 text-emerald-300" : "bg-white/10 text-white/40")
              }
            >
              {sound ? "🔊" : "🔈"}
            </button>
            <button
            type="button"
            onClick={() => setPaperMode((v) => !v)}
            className={
              "flex h-6 items-center rounded-full px-2 font-mono text-[10px] font-bold tracking-wider transition-colors " +
              (paperMode
                ? "bg-[#A67C1E] text-black"
                : "bg-white/10 text-white/70 hover:bg-white/15")
            }
            title={paperMode ? "Revenir au moniteur" : "Afficher le tracé papier 12 dérivations"}
            data-ecg-paper-toggle={paperMode ? "true" : "false"}
          >
            {paperMode ? "MON" : "PAP"}
          </button>
          <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={full ? "Quitter le plein écran" : "Plein écran (paysage)"}
              data-ecg-fullscreen=""
              className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-white/70 hover:bg-white/20"
            >
              {full ? <Minimize2 className="size-3" /> : <Maximize2 className="size-3" />}
            </button>
          </span>
        </div>

        <svg
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          className={full ? "block max-h-none min-h-0 w-full flex-1" : "block w-full"}
          style={full ? undefined : { aspectRatio: `${VIEW_W}/${VIEW_H}` }}
          preserveAspectRatio="none"
          data-ecg-svg=""
          data-ecg-viewbox={`0 0 ${VIEW_W} ${VIEW_H}`}
          data-ecg-sweep={(TRACE_MM / mmPerSec).toFixed(2)}
          data-ecg-mm-per-sec={mmPerSec}
          data-ecg-mm-per-mv={gain}
          aria-label={`Moniteur ECG 12 dérivations à ${bpm} bpm — gain ${gain} mm/mV`}
          role="img"
        >
        
          <defs>
            <pattern id={gridMin} width="1" height="1" patternUnits="userSpaceOnUse">
              <path d="M 1 0 L 0 0 0 1" fill="none" stroke="rgba(0,255,100,0.07)" strokeWidth="0.09" />
            </pattern>
          <pattern id={`paperSmall${uid}`} width="1" height="1" patternUnits="userSpaceOnUse">
            <path d="M 1 0 L 0 0 0 1" fill="none" stroke="#e8c0c0" strokeWidth="0.06" />
          </pattern>
          <pattern id={`paperBig${uid}`} width="5" height="5" patternUnits="userSpaceOnUse">
            <path d="M 5 0 L 0 0 0 5" fill="none" stroke="#c88080" strokeWidth="0.15" />
          </pattern>
            <pattern id={gridMaj} width="5" height="5" patternUnits="userSpaceOnUse">
              <rect width="5" height="5" fill={`url(#${gridMin})`} />
              <path d="M 5 0 L 0 0 0 5" fill="none" stroke="rgba(0,255,100,0.15)" strokeWidth="0.16" />
            </pattern>
            <clipPath id={clipL}>
              <rect x={TRACE_L} y={PAD_TOP} width={TRACE_MM} height={INNER_H} />
            </clipPath>
            <clipPath id={clipR}>
              <rect x={TRACE_R} y={PAD_TOP} width={TRACE_MM} height={INNER_H} />
            </clipPath>
            {/* Un seul cycle par dérivation — répété par <use> ensuite. */}
            {ALL_LEADS.map((lead) => (
              <path key={lead} id={cid(lead)} d={cycles[lead].d} fill="none" />
            ))}
          </defs>

          {paperMode ? (
            <>
              <rect width={VIEW_W} height={VIEW_H} fill="#f8f0dc" />
              <rect width={VIEW_W} height={VIEW_H} fill={`url(#paperSmall${uid})`} />
              <rect width={VIEW_W} height={VIEW_H} fill={`url(#paperBig${uid})`} />
              <text x={TRACE_L + 1} y={PAD_TOP + 4} fontSize="2.8" fontFamily={MONO} fill="#8a3a3a">
                1 mm = 0,04 s · 1 grand carreau = 0,20 s
              </text>
            </>
          ) : (
            <rect width={VIEW_W} height={VIEW_H} fill={`url(#${gridMaj})`} data-ecg-grid="" />
          )}
          <line
            x1={COL_R - COL_GAP / 2}
            y1={PAD_TOP}
            x2={COL_R - COL_GAP / 2}
            y2={VIEW_H - PAD_BOTTOM}
            stroke={dividerColor}
            strokeWidth="0.12"
          />

          {/* Colonne gauche — cycles répétés, défilement par translate. */}
          <g clipPath={`url(#${clipL})`}>
            <g ref={leftScrollRef} data-ecg-scroll="left">
              {leftLeads.map((lead, i) => leadNode(lead, TRACE_L, PAD_TOP + rowL * (i + 0.5)))}
            </g>
          </g>
          {/* Colonne droite */}
          <g clipPath={`url(#${clipR})`}>
            <g ref={rightScrollRef} data-ecg-scroll="right">
              {RIGHT_LEADS.map((lead, i) => leadNode(lead, TRACE_R, PAD_TOP + rowR * (i + 0.5)))}
            </g>
          </g>

          {/* Lignes de base + libellés (statiques, non clippés). */}
          {leftLeads.map((lead, i) => {
            const yMid = PAD_TOP + rowL * (i + 0.5);
            return (
              <g key={lead}>
                <line x1={TRACE_L} y1={yMid} x2={TRACE_L + TRACE_MM} y2={yMid} stroke={subtleLine} strokeWidth="0.06" />
                <text x={COL_L} y={yMid + 1.2} fontSize="3.4" fontFamily={MONO} fontWeight="700" fill={lead === "PLETH" ? (paperMode ? plethColor : C_PLETH) : labelColor}>
                  {lead}
                </text>
              </g>
            );
          })}
          {RIGHT_LEADS.map((lead, i) => {
            const yMid = PAD_TOP + rowR * (i + 0.5);
            return (
              <g key={lead}>
                <line x1={TRACE_R} y1={yMid} x2={TRACE_R + TRACE_MM} y2={yMid} stroke={subtleLine} strokeWidth="0.06" />
                <text x={COL_R} y={yMid + 1.2} fontSize="3.4" fontFamily={MONO} fontWeight="700" fill={labelColor}>
                  {lead}
                </text>
              </g>
            );
          })}

          {/* Curseur de balayage (bord droit du tracé). */}
          <line x1={TRACE_L + TRACE_MM} y1={PAD_TOP} x2={TRACE_L + TRACE_MM} y2={VIEW_H - PAD_BOTTOM} stroke={cursorColor} strokeWidth="0.35" data-ecg-cursor="left" />
          <line x1={TRACE_R + TRACE_MM} y1={PAD_TOP} x2={TRACE_R + TRACE_MM} y2={VIEW_H - PAD_BOTTOM} stroke={cursorColor} strokeWidth="0.35" data-ecg-cursor="right" />

          {/* Panneau latéral — constantes en mode moniteur, références de
              calibrage en mode papier (c'est ce qui rend un tracé lisible et
              interprétable : sans 25 mm/s et sans 1 mV, aucune mesure n'a de
              sens). */}
          <line x1={PANEL_X - COL_GAP / 2} y1={PAD_TOP} x2={PANEL_X - COL_GAP / 2} y2={VIEW_H - PAD_BOTTOM} stroke={dividerColor} strokeWidth="0.12" />
          {paperMode ? (
            <g data-ecg-paper-panel="">
              <text x={PANEL_X} y={PAD_TOP + 5} fontSize="4.2" fontFamily={MONO} fontWeight="700" fill={panelColor}>ECG</text>
              <line x1={PANEL_X - COL_GAP / 2} y1={PAD_TOP + 8} x2={VIEW_W - PAD_X} y2={PAD_TOP + 8} stroke={dividerColor} strokeWidth="0.12" />
              <text x={PANEL_X} y={PAD_TOP + 15} fontSize="2.6" fontFamily={MONO} fill="#8a3a3a">VITESSE</text>
              <text x={PANEL_X} y={PAD_TOP + 20} fontSize="3.6" fontFamily={MONO} fontWeight="700" fill={panelColor}>{mmPerSec} mm/s</text>
              <text x={PANEL_X} y={PAD_TOP + 27} fontSize="2.6" fontFamily={MONO} fill="#8a3a3a">GAIN</text>
              <text x={PANEL_X} y={PAD_TOP + 32} fontSize="3.6" fontFamily={MONO} fontWeight="700" fill={panelColor}>{gain} mm/mV</text>
              <line x1={PANEL_X - COL_GAP / 2} y1={PAD_TOP + 37} x2={VIEW_W - PAD_X} y2={PAD_TOP + 37} stroke={dividerColor} strokeWidth="0.12" />
              <text x={PANEL_X} y={PAD_TOP + 43} fontSize="2.6" fontFamily={MONO} fill="#8a3a3a">ÉTALONNAGE 1 mV</text>
              <path
                d={`M ${PANEL_X} ${PAD_TOP + 100} L ${PANEL_X + 2} ${PAD_TOP + 100} L ${PANEL_X + 2} ${PAD_TOP + 100 - gain} L ${PANEL_X + 7} ${PAD_TOP + 100 - gain} L ${PANEL_X + 7} ${PAD_TOP + 100}`}
                fill="none"
                stroke={panelColor}
                strokeWidth="0.4"
              />
              <text x={PANEL_X + 9} y={PAD_TOP + 92} fontSize="3" fontFamily={MONO} fill={panelColor}>{gain} mm</text>
              <line x1={PANEL_X - COL_GAP / 2} y1={PAD_TOP + 106} x2={VIEW_W - PAD_X} y2={PAD_TOP + 106} stroke={dividerColor} strokeWidth="0.12" />
              <text x={PANEL_X} y={PAD_TOP + 113} fontSize="2.6" fontFamily={MONO} fill="#8a3a3a">FRÉQUENCE</text>
              <text x={PANEL_X} y={PAD_TOP + 127} fontSize="10" fontFamily={MONO} fontWeight="700" fill={panelColor}>{bpm}</text>
              <text x={PANEL_X + 17} y={PAD_TOP + 127} fontSize="3" fontFamily={MONO} fill="#8a3a3a">bpm</text>
              <text x={PANEL_X} y={PAD_TOP + 136} fontSize="2.8" fontFamily={MONO} fill="#8a3a3a">12 dérivations</text>
            </g>
          ) : (
            <g data-ecg-monitor-panel="">
              <text x={PANEL_X} y={PAD_TOP + 5} fontSize="3.6" fontFamily={MONO} fontWeight="700" fill={C_ECG}>ECG</text>
              <text x={VIEW_W - PAD_X} y={PAD_TOP + 5.4} fontSize="4.4" fontFamily={MONO} fill={C_ALERT} textAnchor="end">♥</text>
              <line x1={PANEL_X - COL_GAP / 2} y1={PAD_TOP + 8} x2={VIEW_W - PAD_X} y2={PAD_TOP + 8} stroke={dividerColor} strokeWidth="0.12" />
              <text x={PANEL_X} y={PAD_TOP + 26} fontSize="15" fontFamily={MONO} fontWeight="700" fill={C_ECG}>{bpm}</text>
              <text x={PANEL_X + 23} y={PAD_TOP + 26} fontSize="3.4" fontFamily={MONO} fill="rgba(0,255,106,0.5)">bpm</text>
              <line x1={PANEL_X - COL_GAP / 2} y1={PAD_TOP + 32} x2={VIEW_W - PAD_X} y2={PAD_TOP + 32} stroke={dividerColor} strokeWidth="0.12" />
              <text x={PANEL_X} y={PAD_TOP + 40} fontSize="3.4" fontFamily={MONO} fontWeight="700" fill="#ffffff">NIBP</text>
              <text x={PANEL_X} y={PAD_TOP + 52} fontSize="9" fontFamily={MONO} fontWeight="700" fill="#ffffff">117</text>
              <text x={PANEL_X + 17} y={PAD_TOP + 52} fontSize="6.5" fontFamily={MONO} fontWeight="700" fill="#ffffff">81</text>
              <text x={PANEL_X} y={PAD_TOP + 58} fontSize="2.6" fontFamily={MONO} fill="rgba(255,255,255,0.35)">mmHg</text>
              <line x1={PANEL_X - COL_GAP / 2} y1={PAD_TOP + 62} x2={VIEW_W - PAD_X} y2={PAD_TOP + 62} stroke={dividerColor} strokeWidth="0.12" />
              <text x={PANEL_X} y={PAD_TOP + 70} fontSize="3.4" fontFamily={MONO} fontWeight="700" fill={C_PLETH}>SpO₂</text>
              <text x={PANEL_X} y={PAD_TOP + 86} fontSize="12" fontFamily={MONO} fontWeight="700" fill={C_PLETH}>97</text>
              <text x={PANEL_X + 25} y={PAD_TOP + 86} fontSize="4" fontFamily={MONO} fontWeight="700" fill={C_PLETH}>%</text>
              <line x1={PANEL_X - COL_GAP / 2} y1={PAD_TOP + 92} x2={VIEW_W - PAD_X} y2={PAD_TOP + 92} stroke={dividerColor} strokeWidth="0.12" />
              <text x={PANEL_X} y={PAD_TOP + 100} fontSize="3.4" fontFamily={MONO} fontWeight="700" fill="#ffffff">TEMP</text>
              <text x={PANEL_X} y={PAD_TOP + 114} fontSize="9" fontFamily={MONO} fontWeight="700" fill="#ffffff">37.0</text>
              <text x={PANEL_X + 22} y={PAD_TOP + 114} fontSize="3" fontFamily={MONO} fill="rgba(255,255,255,0.4)">°C</text>
            </g>
          )}
        </svg>
      </div>
      {/* Badge d'aide — HORS du conteneur pivoté, donc toujours lisible à
          l'écran (il invite à tourner l'appareil, cf. repli rotation). */}
      {full && rotateFallback ? (
        <div
          data-ecg-orientation-hint=""
          className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-full bg-black/70 px-3 py-1 font-mono text-[11px] text-white/70 ring-1 ring-white/10"
        >
          📱 Rotation auto indisponible — tourne l'appareil en paysage
        </div>
      ) : null}
    </div>
  );

  /*
   * ── PORTAL ──────────────────────────────────────────────────────────────
   * Rester dans le flux de la page ne suffit PAS : `main > * { animation:
   * page-reveal … both }` (styles.css) laisse sur le conteneur de page un
   * `transform: translateY(0)` PERMANENT (fill-mode `both`), or tout
   * `transform` — même une identité — crée un **bloc conteneur** pour
   * `position: fixed`. Le plein écran se retrouvait alors calé sur la zone de
   * contenu (décalé sous l'en-tête, tronqué par la sidebar) au lieu de
   * l'écran : d'où le « noir en haut, tracé en bas ».
   * On monte donc le moniteur plein écran directement sous <body>, hors de
   * toute transformation d'ancêtre. Le plein écran NATIF (top layer) est
   * immunisé par nature ; le portal sécurise le repli CSS.
   * `document` n'est touché que lorsque `full` est vrai (jamais en SSR).
   */
  if (full && typeof document !== "undefined") return createPortal(monitor, document.body);
  return monitor;
}
