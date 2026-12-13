import { useId, type CSSProperties } from "react";
import { cn } from "@/lib/utils";
import {
  SPECIALTY_VARIANT_LABEL,
  specialtyToVariant,
  type SpecialtyVariant,
} from "./specialty-variant";

/**
 * BANQUE D'ILLUSTRATIONS DE SPÉCIALITÉ — SVG inline, zéro binaire.
 *
 * Contrat (Lot 17) :
 *  • `viewBox="0 0 400 240"` + `preserveAspectRatio="xMidYMid slice"` : le même
 *    dessin remplit aussi bien le médaillon carré du bandeau d'ouverture que la
 *    bande 96 px d'une carte, par recadrage — jamais par déformation ;
 *  • couleurs 100 % tokens CSS existants (`--app-accent`, `--app-primary`,
 *    `--app-gold`, `--app-paper`, `--app-fg`) : aucun hex, aucun import
 *    d'image, donc rien à télécharger et rien à maintenir en `public/` ;
 *  • aucune animation (pas de `<animate>`, pas de transition) : le rendu est
 *    identique à l'écran, à l'impression et en `prefers-reduced-motion` ;
 *  • accessibilité : `decorative` → `aria-hidden` + `focusable="false"` ;
 *    sinon `role="img"` + `<title>` court (« Illustration — Cardiologie »).
 *
 * Les dessins sont volontairement SOBRES : un tracé principal à l'encre
 * (`--app-primary`), des repères à l'accent, un point d'or. Pas de clipart.
 */

const C = {
  primary: "var(--app-primary)",
  accent: "var(--app-accent)",
  gold: "var(--app-gold)",
  paper: "var(--app-paper)",
  fg: "var(--app-fg)",
} as const;

/** Trait principal : encre de la marque, bouts arrondis. */
function ink(width = 2.4): CSSProperties {
  return {
    fill: "none",
    stroke: C.primary,
    strokeWidth: width,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  };
}

/** Trait secondaire : accent. */
function accent(width = 2): CSSProperties {
  return {
    fill: "none",
    stroke: C.accent,
    strokeWidth: width,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  };
}

/** Point d'or — unique signature « premium » de la banque. */
function goldDot(cx: number, cy: number, r = 2.8) {
  return { cx, cy, r, style: { fill: C.gold } as CSSProperties };
}

/* ------------------------------------------------------------------ cardio */

function CardioArt() {
  return (
    <g>
      {/* halo réglé */}
      <circle
        cx={200}
        cy={112}
        r={78}
        style={accent(1.1)}
        strokeOpacity={0.22}
        strokeDasharray="3 9"
      />
      {/* cœur */}
      <path
        d="M200 170 C 160 142 128 118 128 92 C 128 71 144 58 165 58 C 182 58 195 66 200 80 C 205 66 218 58 235 58 C 256 58 272 71 272 92 C 272 118 240 142 200 170 Z"
        style={{ ...ink(2.6), fill: C.accent, fillOpacity: 0.1 }}
      />
      {/* arc aortique suggéré */}
      <path
        d="M166 92 C 176 80 186 96 200 100 C 214 104 224 88 234 92"
        style={accent(2)}
        strokeOpacity={0.7}
      />
      {/* tracé ECG — le point d'or reste DANS le cadre : le médaillon carré du
          bandeau recadre latéralement (x 80–320), un point au-delà serait coupé */}
      <path
        d="M48 200 H96 L108 200 L120 172 L132 226 L144 184 L154 200 H312"
        style={ink(2.4)}
      />
      <circle {...goldDot(316, 200, 3)} />
    </g>
  );
}

/* ------------------------------------------------------------------ pneumo */

function PneumoArt() {
  return (
    <g>
      {/* parenchyme */}
      <path
        d="M174 96 C 146 100 128 128 124 156 C 121 180 132 196 150 194 C 166 192 176 178 176 156 Z"
        style={{ ...accent(1.8), fill: C.accent, fillOpacity: 0.08 }}
      />
      <path
        d="M226 96 C 254 100 272 128 276 156 C 279 180 268 196 250 194 C 234 192 224 178 224 156 Z"
        style={{ ...accent(1.8), fill: C.accent, fillOpacity: 0.08 }}
      />
      {/* trachée + bifurcation */}
      <path d="M200 44 V88" style={ink(3)} />
      <path d="M200 88 C 192 98 178 106 166 114" style={ink(2.6)} />
      <path d="M200 88 C 208 98 222 106 234 114" style={ink(2.6)} />
      {/* arborisation bronchique */}
      <path d="M166 114 C 154 128 147 142 143 156" style={accent(1.8)} strokeOpacity={0.85} />
      <path d="M172 114 C 166 130 163 144 163 158" style={accent(1.8)} strokeOpacity={0.85} />
      <path d="M234 114 C 246 128 253 142 257 156" style={accent(1.8)} strokeOpacity={0.85} />
      <path d="M228 114 C 234 130 237 144 237 158" style={accent(1.8)} strokeOpacity={0.85} />
      <circle {...goldDot(200, 40, 3)} />
    </g>
  );
}

/* ---------------------------------------------------------------- infectio */

const VIRION_CX = 140;
const VIRION_CY = 112;

/** Spicules répartis régulièrement : géométrie calculée, pas de tracé à la main. */
const VIRION_SPIKES = Array.from({ length: 12 }, (_, index) => {
  const angle = (index * Math.PI) / 6;
  return {
    key: `spike-${index}`,
    x1: VIRION_CX + Math.cos(angle) * 40,
    y1: VIRION_CY + Math.sin(angle) * 40,
    x2: VIRION_CX + Math.cos(angle) * 52,
    y2: VIRION_CY + Math.sin(angle) * 52,
  };
});

function InfectioArt() {
  return (
    <g>
      {/* virion */}
      {VIRION_SPIKES.map((spike) => (
        <line
          key={spike.key}
          x1={spike.x1}
          y1={spike.y1}
          x2={spike.x2}
          y2={spike.y2}
          style={accent(2)}
          strokeOpacity={0.75}
        />
      ))}
      <circle
        cx={VIRION_CX}
        cy={VIRION_CY}
        r={40}
        style={{ ...ink(2.6), fill: C.accent, fillOpacity: 0.08 }}
      />
      <circle
        cx={VIRION_CX}
        cy={VIRION_CY}
        r={18}
        style={{ fill: C.gold }}
        fillOpacity={0.18}
        stroke="none"
      />
      <circle {...goldDot(VIRION_CX, VIRION_CY, 3)} />
      {/* bacille — même contrainte de cadre que le tracé ECG */}
      <rect
        x={228}
        y={148}
        width={80}
        height={34}
        rx={17}
        style={{ ...ink(2.4), fill: C.accent, fillOpacity: 0.1 }}
        transform="rotate(-12 268 165)"
      />
      <path d="M246 160 H290" style={accent(1.6)} strokeOpacity={0.6} transform="rotate(-12 268 165)" />
      <path d="M250 172 H284" style={accent(1.6)} strokeOpacity={0.6} transform="rotate(-12 268 165)" />
      <path d="M306 152 C 312 148 316 153 320 150" style={accent(2)} strokeOpacity={0.8} />
      <path d="M308 172 C 314 176 318 171 322 175" style={accent(2)} strokeOpacity={0.8} />
    </g>
  );
}

/* ----------------------------------------------------------------- gyn-obs */

function GynObsArt() {
  return (
    <g>
      {/* utérus */}
      <path
        d="M200 72 C 214 72 224 82 226 94 L 228 124 C 229 146 219 164 200 176 C 181 164 171 146 172 124 L 174 94 C 176 82 186 72 200 72 Z"
        style={{ ...ink(2.6), fill: C.accent, fillOpacity: 0.09 }}
      />
      {/* col */}
      <path d="M192 176 V192" style={ink(2.2)} />
      <path d="M208 176 V192" style={ink(2.2)} />
      <path d="M190 192 H210" style={ink(2.2)} />
      {/* trompes */}
      <path d="M174 94 C 160 82 144 82 130 90" style={accent(2.2)} />
      <path d="M226 94 C 240 82 256 82 270 90" style={accent(2.2)} />
      <path d="M122 84 L130 90 L124 98" style={accent(1.8)} strokeOpacity={0.8} />
      <path d="M278 84 L270 90 L276 98" style={accent(1.8)} strokeOpacity={0.8} />
      {/* ovaires */}
      <ellipse
        cx={116}
        cy={92}
        rx={11}
        ry={8}
        style={{ ...accent(2), fill: C.gold, fillOpacity: 0.14 }}
      />
      <ellipse
        cx={284}
        cy={92}
        rx={11}
        ry={8}
        style={{ ...accent(2), fill: C.gold, fillOpacity: 0.14 }}
      />
      {/* grossesse schématique */}
      <path
        d="M190 114 C 198 104 212 106 214 118 C 216 130 202 138 194 130"
        style={accent(2)}
        strokeOpacity={0.85}
      />
      <circle {...goldDot(206, 114, 2.6)} />
    </g>
  );
}

/* --------------------------------------------------------------- pediatrie */

function PediatrieArt() {
  return (
    <g>
      {/* silhouette d'enfant (buste) */}
      <circle
        cx={140}
        cy={92}
        r={22}
        style={{ ...ink(2.4), fill: C.accent, fillOpacity: 0.1 }}
      />
      <path
        d="M140 114 C 118 118 104 136 100 158 C 98 172 104 178 116 178 H164 C 176 178 182 172 180 158 C 176 136 162 118 140 114 Z"
        style={{ ...accent(2.2), fill: C.accent, fillOpacity: 0.07 }}
      />
      <circle {...goldDot(140, 92, 2.4)} />
      {/* courbe de croissance */}
      <path d="M224 178 V62" style={accent(1.5)} strokeOpacity={0.5} />
      <path d="M224 178 H312" style={accent(1.5)} strokeOpacity={0.5} />
      <path d="M224 162 H252 V140 H280 V118 H308" style={ink(2.4)} />
      <circle {...goldDot(252, 162, 2.4)} />
      <circle {...goldDot(280, 140, 2.4)} />
      <circle {...goldDot(308, 118, 2.8)} />
    </g>
  );
}

/* ------------------------------------------------------------------- neuro */

function NeuroArt() {
  return (
    <g>
      {/* encéphale */}
      <path
        d="M186 60 C 158 58 136 78 136 102 C 124 106 118 118 124 130 C 118 140 126 154 140 154 C 148 168 168 172 182 164 C 190 170 206 170 214 164 C 228 172 248 168 256 154 C 270 154 278 140 272 130 C 278 118 272 106 260 102 C 260 78 238 58 210 60 C 204 56 192 56 186 60 Z"
        style={{ ...ink(2.4), fill: C.accent, fillOpacity: 0.08 }}
      />
      {/* circonvolutions */}
      <path d="M166 84 C 176 94 168 106 178 116" style={accent(1.8)} strokeOpacity={0.8} />
      <path d="M200 72 C 196 90 210 98 206 118" style={accent(1.8)} strokeOpacity={0.8} />
      <path d="M234 86 C 224 96 232 110 222 124" style={accent(1.8)} strokeOpacity={0.8} />
      <path d="M152 126 C 164 130 168 142 160 150" style={accent(1.8)} strokeOpacity={0.8} />
      {/* axone + gaines de myéline */}
      <path d="M78 204 H196" style={ink(2.6)} />
      {[92, 124, 156].map((x) => (
        <rect
          key={`myelin-${x}`}
          x={x}
          y={197}
          width={26}
          height={14}
          rx={7}
          style={{ ...accent(1.8), fill: C.paper, fillOpacity: 0.6 }}
        />
      ))}
      {/* arborisation terminale */}
      <path d="M196 204 L218 190" style={accent(2)} />
      <path d="M196 204 H222" style={accent(2)} />
      <path d="M196 204 L218 218" style={accent(2)} />
      <circle {...goldDot(226, 204, 2.8)} />
    </g>
  );
}

/* ------------------------------------------------------------------ rein */

const KIDNEY_BEAN =
  "M168 54 C 196 54 210 78 204 104 C 198 132 176 160 154 156 C 138 153 130 140 134 124 C 138 108 130 100 138 84 C 144 68 154 54 168 54 Z";

function NephroArt() {
  return (
    <g>
      {/* rein */}
      <path d={KIDNEY_BEAN} style={{ ...ink(2.6), fill: C.accent, fillOpacity: 0.09 }} />
      <path d="M134 118 C 144 122 150 130 148 140" style={accent(1.8)} strokeOpacity={0.8} />
      {/* uretère */}
      <path d="M206 132 C 218 150 214 174 200 192" style={ink(1.8)} />
      {/* néphron : glomérule + tube */}
      <circle
        cx={258}
        cy={84}
        r={13}
        style={{ ...accent(2), fill: C.gold, fillOpacity: 0.14 }}
      />
      <path
        d="M250 80 C 256 73 266 77 268 85 C 270 94 258 98 251 91"
        style={accent(1.6)}
        strokeOpacity={0.85}
      />
      <path
        d="M271 84 C 292 94 296 112 286 126 C 276 140 252 138 248 154 C 244 170 262 178 276 170 C 288 163 290 148 282 138"
        style={accent(2)}
        strokeOpacity={0.85}
      />
      <circle {...goldDot(200, 44, 2.8)} />
    </g>
  );
}

/* --------------------------------------------------------------- digestif */

function DigestifArt() {
  return (
    <g>
      {/* œsophage */}
      <path d="M198 40 V76" style={ink(3)} />
      {/* estomac */}
      <path
        d="M196 78 C 174 86 160 102 161 122 C 162 146 182 160 204 153 C 228 146 242 126 235 106 C 231 93 216 81 198 80 Z"
        style={{ ...ink(2.6), fill: C.accent, fillOpacity: 0.09 }}
      />
      <path d="M228 144 C 244 148 252 160 250 174" style={ink(2.2)} />
      {/* anses intestinales */}
      <path
        d="M126 178 C 146 164 166 192 186 178 C 206 164 226 192 246 178 C 262 167 276 182 282 192"
        style={ink(2.2)}
      />
      <path
        d="M138 202 C 154 190 170 210 190 200 C 210 190 226 210 246 200 C 262 191 274 200 280 206"
        style={accent(1.8)}
        strokeOpacity={0.75}
      />
      <circle {...goldDot(198, 36, 3)} />
    </g>
  );
}

/* -------------------------------------------------------------------- uro */

function UroArt() {
  return (
    <g>
      {/* deux reins */}
      <g style={{ ...ink(2.2), fill: C.accent, fillOpacity: 0.1 }}>
        <path d="M132 56 C 152 54 162 68 160 86 C 158 106 148 118 136 116 C 126 114 122 104 124 92 C 126 78 126 64 132 56 Z" />
        <g transform="translate(400 0) scale(-1 1)">
          <path d="M132 56 C 152 54 162 68 160 86 C 158 106 148 118 136 116 C 126 114 122 104 124 92 C 126 78 126 64 132 56 Z" />
        </g>
      </g>
      {/* uretères */}
      <path d="M150 114 C 156 138 172 154 186 166" style={ink(2)} />
      <path d="M250 114 C 244 138 228 154 214 166" style={ink(2)} />
      {/* vessie */}
      <path
        d="M182 164 C 184 156 216 156 218 164 C 224 184 212 200 200 200 C 188 200 176 184 182 164 Z"
        style={{ ...ink(2.4), fill: C.accent, fillOpacity: 0.12 }}
      />
      <circle {...goldDot(200, 46, 2.8)} />
    </g>
  );
}

/* --------------------------------------------------------- sante-publique */

function SantePubliqueArt() {
  return (
    <g>
      {/* croix */}
      <path
        d="M186 82 H214 V104 H236 V132 H214 V154 H186 V132 H164 V104 H186 Z"
        style={{ ...ink(2.4), fill: C.accent, fillOpacity: 0.1 }}
      />
      {/* ondes de diffusion */}
      <path d="M242.3 89.8 A 30 30 0 0 1 242.3 146.2" style={accent(2)} strokeOpacity={0.55} />
      <path d="M247.7 74.8 A 46 46 0 0 1 247.7 161.2" style={accent(1.8)} strokeOpacity={0.38} />
      <path d="M253.2 59.7 A 62 62 0 0 1 253.2 176.3" style={accent(1.6)} strokeOpacity={0.22} />
      {/* population */}
      {[108, 136, 164, 192, 220, 248, 276].map((x) => (
        <circle key={`pop-${x}`} cx={x} cy={206} r={2.6} style={{ fill: C.accent }} fillOpacity={0.4} />
      ))}
      <circle {...goldDot(200, 66, 2.4)} />
    </g>
  );
}

/* ---------------------------------------------------------------- lecture */

function LectureArt() {
  return (
    <g>
      {/* deux pages ouvertes */}
      <path
        d="M200 78 C 174 62 142 60 116 68 V184 C 144 176 174 178 200 194 Z"
        style={{ ...ink(2.6), fill: C.accent, fillOpacity: 0.08 }}
      />
      <path
        d="M200 78 C 226 62 258 60 284 68 V184 C 256 176 226 178 200 194 Z"
        style={{ ...ink(2.6), fill: C.accent, fillOpacity: 0.08 }}
      />
      {/* pli central */}
      <path d="M200 78 V194" style={ink(2)} />
      {/* lignes de texte */}
      <path d="M134 96 C 154 92 172 94 186 100" style={accent(1.8)} strokeOpacity={0.6} />
      <path d="M134 116 C 154 112 172 114 186 120" style={accent(1.8)} strokeOpacity={0.5} />
      <path d="M134 136 C 150 133 164 134 178 139" style={accent(1.8)} strokeOpacity={0.4} />
      <path d="M214 100 C 228 94 246 92 266 96" style={accent(1.8)} strokeOpacity={0.6} />
      <path d="M214 120 C 228 114 246 112 266 116" style={accent(1.8)} strokeOpacity={0.5} />
      <path d="M214 140 C 226 135 238 134 250 137" style={accent(1.8)} strokeOpacity={0.4} />
      {/* signet */}
      <path
        d="M252 66 V120 L240 108 L228 120 V66"
        style={{ ...accent(2), fill: C.gold, fillOpacity: 0.18 }}
      />
      <circle {...goldDot(200, 52, 2.8)} />
    </g>
  );
}

/* -------------------------------------------------------------------- cas */

function CasArt() {
  return (
    <g>
      {/* dossier */}
      <path
        d="M104 92 V74 H164 L178 90 H296 V190 H104 Z"
        style={{ ...ink(2.6), fill: C.accent, fillOpacity: 0.08 }}
      />
      {/* feuillet intérieur */}
      <path d="M132 116 H232" style={accent(1.8)} strokeOpacity={0.5} />
      <path d="M132 138 H212" style={accent(1.8)} strokeOpacity={0.4} />
      <path d="M132 160 H196" style={accent(1.8)} strokeOpacity={0.3} />
      {/* stéthoscope : deux tubes qui se rejoignent */}
      <path d="M236 104 C 236 130 226 142 226 158" style={ink(2.2)} />
      <path d="M292 104 C 292 130 302 142 302 158" style={ink(2.2)} />
      <path d="M226 158 C 226 178 246 190 264 184" style={ink(2.2)} />
      <path d="M302 158 C 302 176 288 188 272 186" style={ink(2.2)} />
      {/* membrane */}
      <circle
        cx={268}
        cy={184}
        r={13}
        style={{ ...accent(2), fill: C.paper, fillOpacity: 0.5 }}
      />
      <circle {...goldDot(268, 184, 3)} />
      <circle {...goldDot(264, 76, 2.4)} />
    </g>
  );
}

/* --------------------------------------------------------------- demarche */

function DemarcheArt() {
  return (
    <g>
      {/* chemin en pointillés */}
      <path
        d="M96 180 L200 138 L300 96"
        style={accent(2)}
        strokeOpacity={0.45}
        strokeDasharray="9 9"
      />
      {/* trois étapes */}
      <circle
        cx={96}
        cy={180}
        r={12}
        style={{ ...ink(2.2), fill: C.accent, fillOpacity: 0.1 }}
      />
      <circle
        cx={200}
        cy={138}
        r={12}
        style={{ ...ink(2.2), fill: C.accent, fillOpacity: 0.14 }}
      />
      <circle
        cx={300}
        cy={96}
        r={14}
        style={{ ...ink(2.4), fill: C.accent, fillOpacity: 0.18 }}
      />
      {/* flèche de progression, entre l'étape 2 et l'étape 3 */}
      <path d="M242 106 L256 115 L242 124" style={ink(2.2)} />
      <circle {...goldDot(300, 96, 3.4)} />
      {/* point de départ */}
      <circle {...goldDot(96, 180, 2.4)} />
    </g>
  );
}

/* ------------------------------------------------------------------ outil */

const CALC_KEYS = [164, 190, 216].flatMap((x) =>
  [118, 144, 170].map((y) => ({ key: `key-${x}-${y}`, cx: x, cy: y })),
);

function OutilArt() {
  return (
    <g>
      {/* calculatrice */}
      <rect
        x={140}
        y={52}
        width={112}
        height={152}
        rx={16}
        style={{ ...ink(2.6), fill: C.accent, fillOpacity: 0.08 }}
      />
      {/* écran */}
      <rect
        x={154}
        y={66}
        width={84}
        height={34}
        rx={7}
        style={{ ...accent(1.8), fill: C.paper, fillOpacity: 0.55 }}
      />
      <path d="M164 84 H228" style={accent(1.6)} strokeOpacity={0.45} />
      {/* touches */}
      {CALC_KEYS.map((k) => (
        <circle
          key={k.key}
          cx={k.cx}
          cy={k.cy}
          r={6}
          style={{ fill: C.accent }}
          fillOpacity={0.32}
        />
      ))}
      {/* roue clinique / cadran */}
      <circle
        cx={300}
        cy={150}
        r={30}
        style={accent(1.8)}
        strokeOpacity={0.45}
        strokeDasharray="4 8"
      />
      <path d="M300 150 L318 132" style={accent(2.2)} />
      <circle {...goldDot(300, 150, 3)} />
    </g>
  );
}

/* -------------------------------------------------------------- generique */

function GeneriqueArt() {
  return (
    <g>
      {/* croix */}
      <path
        d="M186 78 H214 V102 H238 V130 H214 V154 H186 V130 H162 V102 H186 Z"
        style={{ ...ink(2.6), fill: C.accent, fillOpacity: 0.1 }}
      />
      {/* lignes de manuel */}
      <path d="M258 92 H310" style={accent(2.2)} strokeOpacity={0.8} />
      <path d="M258 112 H300" style={accent(2.2)} strokeOpacity={0.8} />
      <path d="M258 132 H308" style={accent(2.2)} strokeOpacity={0.8} />
      <path d="M258 152 H290" style={accent(2.2)} strokeOpacity={0.8} />
      <circle {...goldDot(313, 92, 2.4)} />
      <circle {...goldDot(303, 112, 2.4)} />
      <circle {...goldDot(311, 132, 2.4)} />
      <circle {...goldDot(293, 152, 2.4)} />
    </g>
  );
}

/** Aiguillage fermé : chaque variante a son dessin, aucune image externe. */
function Art({ variant }: { variant: SpecialtyVariant }) {
  switch (variant) {
    case "cardio":
      return <CardioArt />;
    case "pneumo":
      return <PneumoArt />;
    case "infectio":
      return <InfectioArt />;
    case "gyn-obs":
      return <GynObsArt />;
    case "pediatrie":
      return <PediatrieArt />;
    case "neuro":
      return <NeuroArt />;
    case "nephro":
      return <NephroArt />;
    case "digestif":
      return <DigestifArt />;
    case "uro":
      return <UroArt />;
    case "sante-publique":
      return <SantePubliqueArt />;
    case "lecture":
      return <LectureArt />;
    case "cas":
      return <CasArt />;
    case "demarche":
      return <DemarcheArt />;
    case "outil":
      return <OutilArt />;
    case "generique":
      return <GeneriqueArt />;
  }
}

/**
 * Illustration d'ouverture d'une spécialité.
 *
 * `specialty` est un libellé libre du catalogue : la variante est déduite par
 * `specialtyToVariant` (pure, testée) et peut être forcée par `variant` quand
 * l'appelant sait déjà quoi afficher. Le composant ne consomme aucune prop
 * d'état ni d'effet : il est rendu aussi bien au serveur qu'au client.
 */
export function SpecialtyCover({
  specialty,
  variant,
  className,
  decorative = true,
}: {
  /** Libellé de spécialité (« Cardiologie », « Urgences / Cardiologie »…). */
  specialty?: string;
  /** Force une variante (court-circuite la déduction). */
  variant?: SpecialtyVariant;
  className?: string;
  /**
   * `true` (défaut) : pure décoration, masquée aux lecteurs d'écran — le
   * libellé de spécialité est déjà présent en texte à côté. `false` : l'image
   * porte l'information, elle expose alors un nom accessible.
   */
  decorative?: boolean;
}) {
  const resolved = variant ?? specialtyToVariant(specialty);
  const titleId = useId();
  const title = `Illustration — ${SPECIALTY_VARIANT_LABEL[resolved]}`;

  return (
    <svg
      viewBox="0 0 400 240"
      preserveAspectRatio="xMidYMid slice"
      className={cn("block h-full w-full", className)}
      data-specialty-cover={resolved}
      {...(decorative
        ? { "aria-hidden": true, focusable: "false" }
        : { role: "img", "aria-labelledby": titleId })}
    >
      {decorative ? null : <title id={titleId}>{title}</title>}
      {/* teinte de fond : papier de la marque, jamais un aplat opaque */}
      <rect
        x={-24}
        y={-24}
        width={448}
        height={288}
        style={{ fill: C.paper }}
        fillOpacity={0.35}
      />
      <Art variant={resolved} />
    </svg>
  );
}
