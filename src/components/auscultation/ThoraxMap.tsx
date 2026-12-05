/**
 * ThoraxMap — planche anatomique interactive des foyers d'auscultation.
 *
 * Remplace l'ancien « torse photo-réaliste » (TorsoView v11) par une figure
 * de type atlas : silhouette antérieure, gril costal, sternum, clavicules,
 * cœur et champs pulmonaires en transparence, puis marqueurs numérotés.
 *
 * Géométrie (vue de face, la droite du patient est à GAUCHE de l'image) :
 *  1. Aortique   : 2ᵉ EIC droit, bord sternal droit
 *  2. Pulmonaire : 2ᵉ EIC gauche, bord sternal gauche
 *  3. Erb       : 3ᵉ EIC gauche, bord sternal gauche
 *  4. Tricuspide : 4ᵉ-5ᵉ EIC gauche, bord sternal inférieur
 *  5. Mitral    : 5ᵉ EIC gauche, ligne médio-claviculaire (apex)
 *  A. Trachée, B/C. Sommets, D/E. Axillaires, F/G. Bases, H. Diffus
 *
 * Les zones pulmonaires reprennent les identifiants du catalogue
 * (`trachee`, `sommet-d`, …) pour rester la source unique de vérité.
 */

import { useId } from "react";
import { cn } from "@/lib/utils";

export type FoyerId =
  | "aortique"
  | "pulmonaire"
  | "erb"
  | "tricuspide"
  | "mitral"
  | "trachee"
  | "sommet-d"
  | "sommet-g"
  | "base-d"
  | "base-g"
  | "axillaire-d"
  | "axillaire-g"
  | "diffus";

export type ThoraxMode = "cardiaque" | "pulmonaire";

type Marker = {
  id: FoyerId;
  label: string;
  short: string;
  x: number;
  y: number;
  r: number;
};

const CARDIO_MARKERS: Marker[] = [
  { id: "aortique", label: "Foyer aortique", short: "Aortique", x: 320, y: 232, r: 14 },
  { id: "pulmonaire", label: "Foyer pulmonaire", short: "Pulmonaire", x: 360, y: 232, r: 14 },
  { id: "erb", label: "Foyer d'Erb", short: "Erb", x: 360, y: 268, r: 13 },
  { id: "tricuspide", label: "Foyer tricuspide", short: "Tricuspide", x: 362, y: 316, r: 13 },
  { id: "mitral", label: "Foyer mitral (apex)", short: "Mitral", x: 436, y: 352, r: 14 },
];

const PULMO_MARKERS: Marker[] = [
  { id: "trachee", label: "Trachée", short: "Trachée", x: 340, y: 148, r: 13 },
  { id: "sommet-d", label: "Sommet droit", short: "Sommet D", x: 268, y: 196, r: 13 },
  { id: "sommet-g", label: "Sommet gauche", short: "Sommet G", x: 412, y: 196, r: 13 },
  { id: "axillaire-d", label: "Axillaire droit", short: "Axil. D", x: 178, y: 330, r: 13 },
  { id: "axillaire-g", label: "Axillaire gauche", short: "Axil. G", x: 502, y: 330, r: 13 },
  { id: "base-d", label: "Base droite", short: "Base D", x: 248, y: 468, r: 14 },
  { id: "base-g", label: "Base gauche", short: "Base G", x: 432, y: 468, r: 14 },
  { id: "diffus", label: "Champ diffus", short: "Diffus", x: 340, y: 500, r: 13 },
];

const MARKERS: Record<ThoraxMode, Marker[]> = {
  cardiaque: CARDIO_MARKERS,
  pulmonaire: PULMO_MARKERS,
};

export const THORAX_LEGEND: Record<ThoraxMode, readonly Marker[]> = MARKERS;

const SKIN_LIGHT = "#F7E3CB";
const SKIN_BASE = "#EFD2B2";
const SKIN_SHADOW = "#D2A67F";
const SKIN_DEEP = "#B07C56";
const INK = "#2E2419";
const GOLD = "#B7862B";

/** Silhouette antérieure : cou, épaules, flancs, coupée au rebord costal. */
const BODY_PATH =
  "M 306 0 L 306 42 C 306 72, 290 88, 250 98 " +
  "C 185 112, 120 120, 96 156 C 82 178, 86 214, 96 268 " +
  "C 108 344, 118 430, 128 500 C 134 545, 146 580, 160 612 " +
  "L 520 612 C 534 580, 546 545, 552 500 C 562 430, 572 344, 584 268 " +
  "C 594 214, 598 178, 584 156 C 560 120, 495 112, 430 98 " +
  "C 390 88, 374 72, 374 42 L 374 0 Z";

const HEART_PATH =
  "M 352 244 C 380 228, 414 232, 434 252 C 456 274, 462 308, 452 338 " +
  "C 445 360, 434 372, 420 372 C 396 372, 376 352, 364 326 " +
  "C 352 300, 346 266, 352 244 Z";

const LUNG_RIGHT =
  "M 302 184 C 268 172, 232 182, 208 208 C 178 240, 162 292, 162 352 " +
  "C 162 412, 178 458, 204 478 C 226 494, 262 488, 288 472 " +
  "C 308 460, 318 430, 318 390 C 318 330, 318 248, 302 184 Z";

const LUNG_LEFT =
  "M 378 184 C 412 172, 448 182, 472 208 C 502 240, 518 292, 518 352 " +
  "C 518 412, 502 458, 476 478 C 454 494, 418 488, 392 472 " +
  "C 372 460, 362 430, 362 390 C 362 330, 362 248, 378 184 Z";

export function ThoraxMap({
  mode,
  activeFoyer,
  onFoyerClick,
  className,
}: {
  mode: ThoraxMode;
  activeFoyer?: FoyerId;
  onFoyerClick?: (id: FoyerId) => void;
  className?: string;
}) {
  const markers = MARKERS[mode];
  const active = markers.find((m) => m.id === activeFoyer) ?? null;
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const ref = (name: string) => `${uid}-thorax-${name}`;
  const interactive = Boolean(onFoyerClick);

  return (
    <figure
      className={cn(
        "relative m-0 overflow-hidden rounded-[var(--radius-lg)] border shadow-[var(--shadow-border)]",
        className,
      )}
      style={{
        background: "linear-gradient(165deg,#FCF8EF 0%,#F6EDDC 58%,#EEE0C9 100%)",
        borderColor: "rgba(220,200,169,0.7)",
      }}
    >
      <svg
        viewBox="0 0 680 640"
        width="100%"
        preserveAspectRatio="xMidYMid meet"
        role="group"
        aria-label={
          mode === "cardiaque"
            ? "Planche anatomique du thorax antérieur avec les cinq foyers d'auscultation cardiaque numérotés"
            : "Planche anatomique du thorax antérieur avec les zones d'auscultation pulmonaire"
        }
        className="block w-full select-none"
        style={{ height: "auto" }}
      >
        <defs>
          <linearGradient id={ref("skin")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={SKIN_LIGHT} />
            <stop offset="58%" stopColor={SKIN_BASE} />
            <stop offset="100%" stopColor={SKIN_SHADOW} />
          </linearGradient>
          <linearGradient id={ref("heart")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#C46A63" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#9E3F3B" stopOpacity="0.5" />
          </linearGradient>
          <linearGradient id={ref("lung")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8FB3CD" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#5F87A8" stopOpacity="0.24" />
          </linearGradient>
          <radialGradient id={ref("light")} cx="50%" cy="28%" r="68%">
            <stop offset="0%" stopColor="#FFF8EC" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#FFF8EC" stopOpacity="0" />
          </radialGradient>
          <filter id={ref("soft")} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="6" />
          </filter>
          <filter id={ref("glow")} x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="3" />
          </filter>
          <pattern id={ref("grid")} width="17" height="17" patternUnits="userSpaceOnUse">
            <path d="M 17 0 L 0 0 0 17" fill="none" stroke="#C9B48F" strokeWidth="0.5" opacity="0.35" />
          </pattern>
          <clipPath id={ref("body")}>
            <path d={BODY_PATH} />
          </clipPath>
        </defs>

        {/* Fond : grille d'atlas + vignette */}
        <rect width="680" height="640" fill={`url(#${ref("grid")})`} opacity="0.5" />
        <rect width="680" height="640" fill={`url(#${ref("light")})`} />

        {/* Repères de lecture */}
        <text x="24" y="34" fontSize="11" letterSpacing="2.4" fill="#8A7457" fontFamily="ui-monospace, monospace">
          VUE ANTÉRIEURE
        </text>
        <text x="656" y="34" fontSize="11" textAnchor="end" fill="#8A7457" fontFamily="ui-monospace, monospace">
          {mode === "cardiaque" ? "CŒUR" : "POUMONS"}
        </text>
        <text x="24" y="620" fontSize="12" fontWeight="700" fill={SKIN_DEEP}>
          D
        </text>
        <text x="656" y="620" fontSize="12" fontWeight="700" textAnchor="end" fill={SKIN_DEEP}>
          G
        </text>

        {/* Corps */}
        <ellipse cx="340" cy="618" rx="220" ry="16" fill="#7A5C3E" opacity="0.12" filter={`url(#${ref("soft")})`} />
        <path d={BODY_PATH} fill={`url(#${ref("skin")})`} stroke={SKIN_DEEP} strokeWidth="1.6" strokeOpacity="0.55" />

        <g clipPath={`url(#${ref("body")})`}>
          {/* Ombres latérales et creux sus-claviculaire */}
          <path d="M 108 200 C 120 300, 130 430, 150 560" stroke={SKIN_DEEP} strokeWidth="40" opacity="0.16" fill="none" filter={`url(#${ref("soft")})`} />
          <path d="M 572 200 C 560 300, 550 430, 530 560" stroke={SKIN_DEEP} strokeWidth="40" opacity="0.16" fill="none" filter={`url(#${ref("soft")})`} />
          <ellipse cx="340" cy="120" rx="72" ry="22" fill={SKIN_DEEP} opacity="0.18" filter={`url(#${ref("soft")})`} />

          {/* Champs pulmonaires */}
          <path d={LUNG_RIGHT} fill={`url(#${ref("lung")})`} stroke="#4F7595" strokeWidth="1.4" strokeDasharray="7 5" strokeOpacity="0.7" />
          <path d={LUNG_LEFT} fill={`url(#${ref("lung")})`} stroke="#4F7595" strokeWidth="1.4" strokeDasharray="7 5" strokeOpacity="0.7" />

          {/* Arbre bronchique */}
          <g stroke="#4F7595" strokeWidth="2.4" fill="none" strokeLinecap="round" opacity="0.55">
            <path d="M 340 196 L 340 250" />
            <path d="M 340 232 C 312 240, 286 258, 268 286" />
            <path d="M 340 232 C 368 240, 394 258, 412 286" />
            <path d="M 300 262 C 286 278, 276 300, 272 322" strokeWidth="1.7" />
            <path d="M 380 262 C 394 278, 404 300, 408 322" strokeWidth="1.7" />
          </g>

          {/* Scissures et hiles — lecture radiologique de la planche */}
          <g stroke="#4F7595" strokeWidth="1" opacity="0.32" fill="none" strokeDasharray="4 4">
            <path d="M 172 300 Q 240 322, 312 300" />
            <path d="M 368 300 Q 440 322, 508 300" />
            <path d="M 200 246 Q 240 260, 280 274" />
            <path d="M 480 246 Q 440 260, 400 274" />
          </g>

          {/* Cœur + gros vaisseaux (atténué en mode poumons) */}
          <g opacity={mode === "pulmonaire" ? 0.55 : 1}>
          <path d={HEART_PATH} fill={`url(#${ref("heart")})`} stroke="#8E3A36" strokeWidth="1.8" strokeOpacity="0.85" />
          <g stroke="#9A4A45" strokeWidth="1.3" fill="none" opacity="0.6">
            <path d="M 356 252 C 386 270, 406 300, 416 338" />
            <path d="M 370 240 C 382 262, 388 286, 392 310" />
          </g>
          <g stroke="#A65B55" strokeWidth="9" fill="none" strokeLinecap="round" opacity="0.6">
            <path d="M 408 246 C 414 222, 412 200, 398 186" />
            <path d="M 380 244 C 372 222, 366 206, 352 196" />
          </g>
          </g>

          {/* Sternum */}
          <path d="M 328 150 L 352 150 L 350 214 L 330 214 Z" fill="#F8E9D4" stroke={SKIN_DEEP} strokeWidth="1.2" strokeOpacity="0.55" />
          <rect x="330" y="214" width="20" height="206" rx="4" fill="#F8E9D4" stroke={SKIN_DEEP} strokeWidth="1.2" strokeOpacity="0.55" />
          <path d="M 330 420 L 350 420 L 340 444 Z" fill="#F8E9D4" stroke={SKIN_DEEP} strokeWidth="1.2" strokeOpacity="0.55" />
          <path d="M 340 158 L 340 416" stroke={SKIN_DEEP} strokeWidth="1" opacity="0.35" strokeDasharray="3 4" />

          {/* Angle de Louis (repère du 2ᵉ EIC) */}
          <path d="M 324 214 L 356 214" stroke={GOLD} strokeWidth="2" opacity="0.75" />

          {/* Clavicules */}
          <g strokeLinecap="round">
            <path d="M 344 152 C 268 132, 196 128, 120 144" stroke={SKIN_DEEP} strokeWidth="7" opacity="0.35" fill="none" filter={`url(#${ref("soft")})`} />
            <path d="M 344 150 C 268 130, 196 126, 120 142" stroke="#FFF0DA" strokeWidth="3.2" opacity="0.85" fill="none" />
            <path d="M 336 152 C 412 132, 484 128, 560 144" stroke={SKIN_DEEP} strokeWidth="7" opacity="0.35" fill="none" filter={`url(#${ref("soft")})`} />
            <path d="M 336 150 C 412 130, 484 126, 560 142" stroke="#FFF0DA" strokeWidth="3.2" opacity="0.85" fill="none" />
          </g>

          {/* Gril costal */}
          {Array.from({ length: 8 }, (_, i) => {
            const y = 176 + i * 42;
            return (
              <g key={y} stroke={SKIN_DEEP} fill="none" strokeLinecap="round">
                <path d={`M 330 ${y + 10} C 262 ${y + 6}, 196 ${y + 18}, 148 ${y + 40}`} strokeWidth="3.2" opacity={0.42 - i * 0.025} />
                <path d={`M 330 ${y + 16} C 264 ${y + 12}, 200 ${y + 24}, 154 ${y + 46}`} strokeWidth="1.2" opacity={0.24 - i * 0.015} />
                <path d={`M 350 ${y + 10} C 418 ${y + 6}, 484 ${y + 18}, 532 ${y + 40}`} strokeWidth="3.2" opacity={0.42 - i * 0.025} />
                <path d={`M 350 ${y + 16} C 416 ${y + 12}, 480 ${y + 24}, 526 ${y + 46}`} strokeWidth="1.2" opacity={0.24 - i * 0.015} />
              </g>
            );
          })}

          {/* Rebord costal / diaphragme */}
          <path d="M 340 444 C 280 470, 214 500, 162 540" stroke={SKIN_DEEP} strokeWidth="3" opacity="0.4" fill="none" />
          <path d="M 340 444 C 400 470, 466 500, 518 540" stroke={SKIN_DEEP} strokeWidth="3" opacity="0.4" fill="none" />
          <path d="M 196 512 Q 268 540, 340 520 Q 412 540, 484 512" stroke="#8FA9BC" strokeWidth="2.4" opacity="0.55" fill="none" strokeDasharray="8 6" />

          {/* Lignes médio-claviculaires */}
          <path d="M 248 176 L 248 512" stroke={GOLD} strokeWidth="1.2" strokeDasharray="5 6" opacity="0.5" />
          <path d="M 432 176 L 432 512" stroke={GOLD} strokeWidth="1.2" strokeDasharray="5 6" opacity="0.5" />
        </g>

        {/* Marqueurs */}
        {markers.map((m, i) => {
          const isActive = m.id === activeFoyer;
          const number = i + 1;
          return (
            <g
              key={m.id}
              onClick={() => onFoyerClick?.(m.id)}
              onKeyDown={(e) => {
                if (!interactive) return;
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onFoyerClick?.(m.id);
                }
              }}
              role={interactive ? "button" : undefined}
              tabIndex={interactive ? 0 : -1}
              aria-label={m.label}
              aria-pressed={interactive ? isActive : undefined}
              className={cn("ausc-marker", interactive && "cursor-pointer")}
              data-foyer={m.id}
              data-active={isActive ? "true" : "false"}
            >
              <title>{m.label}</title>
              {isActive && (
                <>
                  <circle cx={m.x} cy={m.y} r={m.r + 5} fill="none" stroke={GOLD} strokeWidth="2">
                    <animate attributeName="r" from={m.r + 5} to={m.r + 28} dur="1.9s" repeatCount="indefinite" />
                    <animate attributeName="opacity" from="0.8" to="0" dur="1.9s" repeatCount="indefinite" />
                  </circle>
                  <circle cx={m.x} cy={m.y} r={m.r + 5} fill="none" stroke={GOLD} strokeWidth="2">
                    <animate attributeName="r" from={m.r + 5} to={m.r + 28} dur="1.9s" begin="0.95s" repeatCount="indefinite" />
                    <animate attributeName="opacity" from="0.8" to="0" dur="1.9s" begin="0.95s" repeatCount="indefinite" />
                  </circle>
                </>
              )}
              <circle cx={m.x} cy={m.y + 2} r={m.r + 1} fill={INK} opacity="0.16" filter={`url(#${ref("glow")})`} />
              <circle
                cx={m.x}
                cy={m.y}
                r={m.r}
                fill={isActive ? "#8A5E14" : "#FFFCF5"}
                stroke={isActive ? "#4A3208" : "#4C3A22"}
                strokeWidth="2"
                className="transition-[fill,stroke] duration-200"
              />
              <text
                x={m.x}
                y={m.y + 4.5}
                textAnchor="middle"
                fontSize="12"
                fontWeight="700"
                fill={isActive ? "#FFF8E7" : "#2A1E0A"}
                style={{ pointerEvents: "none" }}
                fontFamily="ui-sans-serif, system-ui, sans-serif"
              >
                {number}
              </text>
            </g>
          );
        })}

        {/* Étiquette du repère actif, reliée par un fil */}
        {active && (
          <g pointerEvents="none">
            <line
              x1={active.x + (active.x < 340 ? -active.r - 2 : active.r + 2)}
              y1={active.y}
              x2={active.x + (active.x < 340 ? -58 : 58)}
              y2={active.y - 26}
              stroke={GOLD}
              strokeWidth="1.2"
              strokeDasharray="3 3"
            />
            <rect
              x={active.x + (active.x < 340 ? -166 : 44)}
              y={active.y - 46}
              width="124"
              height="24"
              rx="12"
              fill="#FFFCF5"
              stroke={GOLD}
              strokeWidth="1.2"
            />
            <text
              x={active.x + (active.x < 340 ? -104 : 106)}
              y={active.y - 29}
              textAnchor="middle"
              fontSize="11"
              fontWeight="600"
              fill="#3A2A12"
            >
              {active.short}
            </text>
          </g>
        )}
      </svg>

      <figcaption className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t px-3 py-2 text-[10px] leading-tight">
        <span>
          {mode === "cardiaque"
            ? "5 foyers valvulaires — droite du patient à gauche de l'image"
            : "Zones pulmonaires — droite du patient à gauche de l'image"}
        </span>
        <span className="font-mono text-[9px] uppercase tracking-[0.16em]" style={{ color: "#8A7457" }}>
          Cliquez un repère
        </span>
      </figcaption>
    </figure>
  );
}

export function thoraxMarkerShort(mode: ThoraxMode, id: FoyerId): string {
  return MARKERS[mode].find((m) => m.id === id)?.short ?? id;
}
