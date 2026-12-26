import { useId } from "react";

import {
  SPECIALTY_VARIANTS,
  SPECIALTY_VARIANT_LABELS,
  resolveSpecialtyVariant,
  type SpecialtyVariant,
} from "./specialty-variant";

/**
 * Planches d'illustration de spécialité — **SVG inline**, style « atlas ».
 *
 * Contrat graphique (verrouillé par la revue éditoriale, passe « atlas premium ») :
 *  - `viewBox="0 0 400 240"`, composition centrée, marges ≥ 24 px ;
 *  - fond papier `var(--app-paper)`, aucun dégradé, aucune ombre, aucune animation ;
 *  - trait principal `var(--app-primary)` d'épaisseur **2,6** (détails 1,8) ;
 *  - **une seule** couleur d'accent (`var(--app-accent)`) ;
 *  - chaque motif porte au moins **un aplat d'accent** (opacité 0,18) sur le
 *    papier — jamais superposé à une forme pleine, où il serait invisible — et
 *    **une forme pleine** `var(--app-primary)` à 0,9 pour la structure clé
 *    (cœur, hématies, virion, écran de moniteur…) ;
 *  - **trame de points** `var(--app-primary)` à 0,08 dans une bande de fond
 *    propre à chaque planche : elle ne recouvre jamais le dessin (les zones sont
 *    choisies sous les coordonnées du motif) ;
 *  - **cadre de planche** : filet intérieur 1 px à 16 px des bords, opacité 0,12,
 *    et numéro de planche en haut à droite (`var(--app-fg)` 9 px, opacité 0,35) ;
 *  - l'or (`var(--app-gold)`) ne sert qu'à **un** détail : le point de la marque
 *    de planche en bas à gauche ;
 *  - aucun code hexadécimal : uniquement des tokens de thème.
 *
 * Les tracés sont volontairement en coordonnées absolues (pas de `transform` de
 * composition) pour rester lisibles et stables d'une carte à l'autre. Le seul
 * `transform` utilisé est la rotation des spicules du virion.
 */

const primary = {
  fill: "none",
  stroke: "var(--app-primary)",
  strokeWidth: 2.6,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  vectorEffect: "non-scaling-stroke",
} as const;

const fine = {
  ...primary,
  strokeWidth: 1.8,
} as const;

const accent = {
  ...primary,
  stroke: "var(--app-accent)",
  strokeWidth: 2.4,
} as const;

/** Aplat d'accent : 0,18 — au-dessus du plancher 0,14 du contrat. */
const accentWash = {
  fill: "var(--app-accent)",
  fillOpacity: 0.18,
  stroke: "none",
} as const;

/** Forme pleine de la structure anatomique clé : 0,9. */
const solid = {
  fill: "var(--app-primary)",
  fillOpacity: 0.9,
  stroke: "none",
} as const;

/** Détail gravé **sur** une forme pleine : le papier fait office de réserve. */
const paperDetail = {
  ...primary,
  stroke: "var(--app-paper)",
  strokeWidth: 1.8,
} as const;

/** Bande de trame de points : coordonnées choisies hors du dessin. */
type TrameBand = { x: number; y: number; w: number; h: number };

/**
 * Zones de trame, planche par planche.
 *
 * Elles suivent les coordonnées des tracés : chaque bande est posée dans une
 * zone vide de la composition (ou sous les seuls tracés qui la traversent), de
 * sorte que la trame ne passe jamais sur le motif.
 */
const TRAME: Record<SpecialtyVariant, TrameBand> = {
  cardio: { x: 28, y: 28, w: 88, h: 56 },
  hemato: { x: 28, y: 28, w: 76, h: 56 },
  infectio: { x: 28, y: 152, w: 88, h: 50 },
  pneumo: { x: 28, y: 28, w: 88, h: 56 },
  nephro: { x: 184, y: 26, w: 84, h: 42 },
  urologie: { x: 28, y: 26, w: 72, h: 42 },
  endocrino: { x: 28, y: 28, w: 88, h: 56 },
  metabolisme: { x: 276, y: 150, w: 88, h: 56 },
  dermato: { x: 28, y: 26, w: 80, h: 40 },
  pediatrie: { x: 28, y: 26, w: 76, h: 34 },
  "gyn-obs": { x: 28, y: 28, w: 88, h: 56 },
  psychiatrie: { x: 28, y: 26, w: 60, h: 44 },
  orl: { x: 28, y: 28, w: 88, h: 56 },
  rhumato: { x: 28, y: 28, w: 88, h: 56 },
  ortho: { x: 28, y: 28, w: 88, h: 56 },
  gastro: { x: 28, y: 28, w: 88, h: 56 },
  urgences: { x: 28, y: 28, w: 88, h: 56 },
  reanimation: { x: 28, y: 166, w: 88, h: 36 },
  ophtalmo: { x: 28, y: 26, w: 56, h: 40 },
  stomato: { x: 28, y: 28, w: 88, h: 56 },
  chirurgie: { x: 28, y: 28, w: 88, h: 56 },
  neuro: { x: 28, y: 26, w: 60, h: 40 },
  generique: { x: 28, y: 28, w: 88, h: 56 },
};

/** Numéro de planche éditorial (`PL. 01` … `PL. 22` pour le repli). */
function plateNumber(variant: SpecialtyVariant): string {
  const index = SPECIALTY_VARIANTS.indexOf(variant as (typeof SPECIALTY_VARIANTS)[number]);
  const value = index >= 0 ? index + 1 : SPECIALTY_VARIANTS.length + 1;
  return String(value).padStart(2, "0");
}

/**
 * Variation déterministe de la marque de planche.
 *
 * `seed` est conservé pour les surfaces éditoriales qui veulent distinguer deux
 * cartes d'une même spécialité. `/nosographie` ne le transmet **pas** : la
 * planche reste alors strictement identique pour toutes les cartes.
 */
export function coverVariation(seed?: number): number {
  if (seed === undefined || !Number.isFinite(seed)) return 0;
  return Math.abs(Math.trunc(seed)) % 4;
}

function PlateMark({ variation }: { variation: number }) {
  const end = 46 + variation * 6;
  return (
    <g>
      <path d={`M26 208 H${end}`} {...fine} />
      <circle cx={end + 8} cy={208} r={2.4} fill="var(--app-gold)" />
    </g>
  );
}

/** Filet intérieur + repère de planche (coin supérieur droit). */
function PlateFrame({ variant }: { variant: SpecialtyVariant }) {
  return (
    <g>
      <rect
        x={16}
        y={16}
        width={368}
        height={208}
        fill="none"
        stroke="var(--app-primary)"
        strokeOpacity={0.12}
        strokeWidth={1}
        vectorEffect="non-scaling-stroke"
      />
      <text
        x={368}
        y={32}
        textAnchor="end"
        fontSize={9}
        letterSpacing="0.12em"
        fill="var(--app-fg)"
        fillOpacity={0.35}
        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
      >
        {`PL. ${plateNumber(variant)}`}
      </text>
    </g>
  );
}

function CoverArt({ variant }: { variant: SpecialtyVariant }) {
  switch (variant) {
    /* ------------------------------------------------------------------ */
    case "cardio": {
      const heart =
        "M200 148 C176 130 152 112 152 90 C152 72 165 60 181 60 C191 60 198 66 200 72 C202 66 209 60 219 60 C235 60 248 72 248 90 C248 112 224 130 200 148 Z";
      return (
        <>
          {/* Aplat d'accent : le front du complexe QRS. */}
          <path d="M152 208 L166 152 L180 194 Z" {...accentWash} />
          <path d={heart} {...solid} />
          <path d={heart} {...primary} />
          <path d="M200 144 C194 130 188 120 182 110" {...accent} />
          <path d="M52 194 H124 L138 168 L152 208 L166 154 L180 194 H348" {...primary} />
          <circle cx={166} cy={154} r={2.4} fill="var(--app-accent)" />
        </>
      );
    }

    /* ------------------------------------------------------------------ */
    case "hemato":
      return (
        <>
          <ellipse cx={142} cy={88} rx={36} ry={26} {...solid} />
          <ellipse cx={142} cy={88} rx={36} ry={26} {...primary} />
          <ellipse cx={142} cy={88} rx={14} ry={8} fill="var(--app-paper)" />
          <ellipse cx={250} cy={78} rx={28} ry={21} {...solid} />
          <ellipse cx={250} cy={78} rx={28} ry={21} {...primary} />
          <ellipse cx={250} cy={78} rx={11} ry={6} fill="var(--app-paper)" />
          {/* Aplat d'accent : la goutte, en réserve sur le papier. */}
          <path
            d="M208 112 C188 138 176 154 176 172 C176 190 190 202 208 202 C226 202 240 190 240 172 C240 154 228 138 208 112 Z"
            {...accentWash}
          />
          <path
            d="M208 112 C188 138 176 154 176 172 C176 190 190 202 208 202 C226 202 240 190 240 172 C240 154 228 138 208 112 Z"
            {...primary}
          />
          <path d="M208 134 C208 146 196 160 196 172 C196 180 202 186 208 186" {...accent} />
          <circle cx={310} cy={128} r={9} {...fine} />
          <circle cx={310} cy={128} r={3} fill="var(--app-accent)" />
        </>
      );

    /* ------------------------------------------------------------------ */
    case "infectio":
      return (
        <>
          {/* Virion plein : la structure clé de la planche. */}
          <circle cx={132} cy={112} r={44} {...solid} />
          <circle cx={132} cy={112} r={44} {...primary} />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
            <path
              key={angle}
              d="M132 66 V56"
              transform={`rotate(${angle} 132 112)`}
              {...fine}
            />
          ))}
          <circle cx={132} cy={112} r={20} {...paperDetail} />
          <circle cx={132} cy={112} r={10} fill="var(--app-accent)" />
          {/* Aplat d'accent : le bacille. */}
          <path
            d="M262 132 H314 A17 17 0 0 1 314 166 H262 A17 17 0 0 1 262 132 Z"
            {...accentWash}
          />
          <path
            d="M262 132 H314 A17 17 0 0 1 314 166 H262 A17 17 0 0 1 262 132 Z"
            {...primary}
          />
          <path d="M288 132 V166" {...fine} />
          <path d="M331 142 C342 136 346 150 354 144" {...fine} />
          <path d="M331 160 C340 160 346 168 354 164" {...fine} />
        </>
      );

    /* ------------------------------------------------------------------ */
    case "pneumo":
      return (
        <>
          {/* Aplats d'accent : les champs pulmonaires, derrière l'arbre. */}
          <ellipse cx={132} cy={140} rx={46} ry={52} {...accentWash} />
          <ellipse cx={268} cy={140} rx={46} ry={52} {...accentWash} />
          {/* Trachée pleine : la structure clé. */}
          <path d="M195 38 H205 V92 H195 Z" {...solid} />
          <path d="M200 38 V92" {...primary} />
          <circle cx={200} cy={92} r={4} fill="var(--app-accent)" />
          <path d="M200 92 C186 102 174 108 160 114" {...primary} />
          <path d="M160 114 C150 102 142 94 130 88" {...fine} />
          <path d="M160 114 C148 128 138 140 132 154" {...primary} />
          <path d="M132 154 C126 166 116 174 108 180" {...fine} />
          <path d="M132 154 C144 164 152 172 156 184" {...fine} />
          <path d="M200 92 C214 102 226 108 240 114" {...primary} />
          <path d="M240 114 C250 102 258 94 270 88" {...fine} />
          <path d="M240 114 C252 128 262 140 268 154" {...primary} />
          <path d="M268 154 C274 166 284 174 292 180" {...fine} />
          <path d="M268 154 C256 164 248 172 244 184" {...fine} />
          <path d="M96 200 C124 208 152 190 200 200 C248 210 276 192 304 200" {...fine} />
        </>
      );

    /* ------------------------------------------------------------------ */
    case "nephro": {
      const kidney =
        "M156 50 C112 50 84 82 84 120 C84 158 112 190 156 190 C170 190 178 182 178 172 C178 160 164 156 164 146 C164 134 180 130 180 118 C180 86 172 50 156 50 Z";
      return (
        <>
          <path d={kidney} {...solid} />
          <path d={kidney} {...primary} />
          <path d="M178 96 C214 82 250 74 272 80" {...fine} />
          <path d="M170 172 C186 184 194 196 198 206" {...primary} />
          {/* Aplat d'accent : le glomérule. */}
          <circle cx={292} cy={80} r={20} {...accentWash} />
          <circle cx={292} cy={80} r={20} {...primary} />
          <path d="M282 72 C290 64 302 70 300 82 C298 92 286 94 282 86" {...fine} />
          <path
            d="M292 100 C292 124 262 128 262 148 C262 168 296 166 296 184 C296 196 280 200 264 198"
            {...accent}
          />
        </>
      );
    }

    /* ------------------------------------------------------------------ */
    case "urologie":
      return (
        <>
          {/* Reins discrets, uretères et vessie : appareil urinaire bas. */}
          <path d="M132 62 C112 52 96 66 98 88 C100 108 118 116 134 102 C144 92 144 72 132 62 Z" {...accentWash} />
          <path d="M132 62 C112 52 96 66 98 88 C100 108 118 116 134 102 C144 92 144 72 132 62 Z" {...fine} />
          <path d="M268 62 C288 52 304 66 302 88 C300 108 282 116 266 102 C256 92 256 72 268 62 Z" {...accentWash} />
          <path d="M268 62 C288 52 304 66 302 88 C300 108 282 116 266 102 C256 92 256 72 268 62 Z" {...fine} />
          <path d="M132 102 C138 118 154 126 164 138" {...accent} />
          <path d="M268 102 C262 118 246 126 236 138" {...accent} />
          {/* Forme pleine : la vessie ; la prostate est individualisée dessous. */}
          <path d="M164 118 C176 104 188 108 200 116 C212 108 224 104 236 118 C250 136 238 164 220 174 C210 180 190 180 180 174 C162 164 150 136 164 118 Z" {...solid} />
          <path d="M164 118 C176 104 188 108 200 116 C212 108 224 104 236 118 C250 136 238 164 220 174 C210 180 190 180 180 174 C162 164 150 136 164 118 Z" {...primary} />
          <path d="M200 180 V198" {...accent} />
          <ellipse cx={200} cy={202} rx={20} ry={10} {...accentWash} />
          <ellipse cx={200} cy={202} rx={20} ry={10} {...primary} />
          <path d="M180 202 H220" {...fine} />
        </>
      );

    /* ------------------------------------------------------------------ */
    case "endocrino":
      return (
        <>
          <path d="M184 56 V178" {...primary} />
          <path d="M216 56 V178" {...primary} />
          {[64, 86, 108, 130, 152].map((y) => (
            <path key={y} d={`M184 ${y} H216`} {...fine} />
          ))}
          <ellipse cx={156} cy={104} rx={28} ry={40} transform="rotate(-16 156 104)" {...solid} />
          <ellipse cx={156} cy={104} rx={28} ry={40} transform="rotate(-16 156 104)" {...primary} />
          {/* Aplat d'accent : le lobe controlatéral. */}
          <ellipse cx={244} cy={104} rx={28} ry={40} transform="rotate(16 244 104)" {...accentWash} />
          <ellipse cx={244} cy={104} rx={28} ry={40} transform="rotate(16 244 104)" {...primary} />
          <path d="M184 118 H216" {...primary} />
          <circle cx={330} cy={58} r={10} {...primary} />
          <path d="M330 68 V98" {...accent} />
          <path d="M324 92 L330 100 L336 92" {...accent} />
          <ellipse cx={330} cy={126} rx={16} ry={12} {...primary} />
          <path d="M330 138 V182" {...accent} />
          <path d="M324 176 L330 184 L336 176" {...accent} />
          <circle cx={330} cy={196} r={8} {...primary} />
        </>
      );

    /* ------------------------------------------------------------------ */
    case "metabolisme":
      return (
        <>
          {/* Aplat d'accent : le substrat ; hexose plein à droite. */}
          <path d="M194 120 L167 167 L113 167 L86 120 L113 73 L167 73 Z" {...accentWash} />
          <path d="M194 120 L167 167 L113 167 L86 120 L113 73 L167 73 Z" {...primary} />
          <path d="M162 120 L151 139 L129 139 L118 120 L129 101 L151 101 Z" {...accent} />
          <path d="M206 120 H286" {...accent} />
          <path d="M276 110 L290 120 L276 130" {...accent} />
          <path d="M358 120 L342 148 L310 148 L294 120 L310 92 L342 92 Z" {...solid} />
          <path d="M358 120 L342 148 L310 148 L294 120 L310 92 L342 92 Z" {...primary} />
        </>
      );

    /* ------------------------------------------------------------------ */
    case "dermato":
      return (
        <>
          {/* Aplat d'accent : le derme, entre deux lignes de peau. */}
          <rect x={56} y={140} width={288} height={26} {...accentWash} />
          {/* Forme pleine : la lésion. */}
          <ellipse cx={156} cy={74} rx={10} ry={6} {...solid} />
          <path d="M48 72 C104 60 152 84 208 72 C264 60 312 76 352 66" {...primary} />
          <path d="M48 124 C104 112 152 136 208 124 C264 112 312 128 352 118" {...primary} />
          <path d="M48 178 C104 166 152 190 208 178 C264 166 312 182 352 172" {...primary} />
          <path d="M48 72 V178" {...fine} />
          <path d="M352 66 V172" {...fine} />
          <path d="M156 74 C150 58 140 44 142 32" {...accent} />
          <circle cx={156} cy={78} r={5} {...accent} />
          <circle cx={110} cy={96} r={3} fill="var(--app-primary)" />
          <circle cx={248} cy={94} r={3} fill="var(--app-primary)" />
          <circle cx={198} cy={100} r={3} fill="var(--app-primary)" />
          <path d="M84 198 C108 190 128 202 152 194" {...primary} />
        </>
      );

    /* ------------------------------------------------------------------ */
    case "pediatrie":
      return (
        <>
          {/* Aplat d'accent : l'aire sous la courbe de croissance. */}
          <path
            d="M244 184 C264 180 270 152 286 144 C302 136 314 110 340 92 L340 200 H244 Z"
            {...accentWash}
          />
          {/* Forme pleine : la tête du nourrisson. */}
          <circle cx={138} cy={92} r={28} {...solid} />
          <circle cx={138} cy={92} r={28} {...primary} />
          <path d="M124 66 C120 56 130 50 135 60" {...fine} />
          <circle cx={128} cy={90} r={2} fill="var(--app-paper)" />
          <circle cx={148} cy={90} r={2} fill="var(--app-paper)" />
          <path d="M130 104 C136 110 144 110 150 104" {...paperDetail} />
          <path d="M104 190 C104 150 118 134 138 134 C158 134 172 150 172 190" {...primary} />
          <path d="M112 160 C124 166 152 166 164 160" {...fine} />
          <path d="M236 200 V56" {...primary} />
          <path d="M236 200 H348" {...primary} />
          <path d="M244 184 C264 180 270 152 286 144 C302 136 314 110 340 92" {...accent} />
          <circle cx={244} cy={184} r={3} fill="var(--app-accent)" />
          <circle cx={286} cy={144} r={3} fill="var(--app-accent)" />
          <circle cx={340} cy={92} r={3} fill="var(--app-accent)" />
        </>
      );

    /* ------------------------------------------------------------------ */
    case "gyn-obs": {
      const uterus =
        "M168 84 C188 74 208 74 228 84 C242 92 246 108 240 124 C234 140 216 154 204 166 C200 170 198 176 196 182 C194 176 192 170 188 166 C176 154 158 140 152 124 C146 108 150 92 168 84 Z";
      return (
        <>
          <path d={uterus} {...solid} />
          <path d={uterus} {...primary} />
          <path d="M168 90 C140 84 118 92 106 108" {...primary} />
          <path d="M228 90 C256 84 278 92 290 108" {...primary} />
          {/* Aplat d'accent : les deux gonades. */}
          <ellipse cx={100} cy={120} rx={11} ry={8} {...accentWash} />
          <ellipse cx={100} cy={120} rx={11} ry={8} {...primary} />
          <ellipse cx={296} cy={120} rx={11} ry={8} {...accentWash} />
          <ellipse cx={296} cy={120} rx={11} ry={8} {...primary} />
          <path d="M188 182 V198 H204 V182" {...fine} />
          <circle cx={196} cy={122} r={9} {...accent} />
          <path d="M196 131 C208 136 212 148 204 156 C198 161 192 158 190 152" {...accent} />
        </>
      );
    }

    /* ------------------------------------------------------------------ */
    case "psychiatrie": {
      const head =
        "M124 200 C116 182 120 168 114 156 C104 140 96 122 100 102 C104 76 126 58 152 56 C180 54 200 72 202 96 C203 108 198 116 200 124 C202 132 210 136 208 143 C206 150 197 150 195 157 C193 165 197 171 192 177 C187 183 177 184 173 191 C171 196 173 199 177 200 Z";
      return (
        <>
          {/* Aplat d'accent : la zone des ondes cérébrales. */}
          <rect x={232} y={100} width={108} height={56} {...accentWash} />
          <path d={head} {...solid} />
          <path d={head} {...primary} />
          <circle cx={170} cy={104} r={2.5} fill="var(--app-paper)" />
          <path d="M150 108 C142 110 140 120 148 126" {...paperDetail} />
          <path d="M236 112 q12 -16 24 0 t24 0 t24 0 t24 0" {...accent} />
          <path d="M236 140 q14 10 28 0 t28 0 t28 0" {...fine} />
        </>
      );
    }

    /* ------------------------------------------------------------------ */
    case "orl":
      return (
        <>
          <path
            d="M198 36 C156 44 132 78 136 116 C139 142 154 158 158 178 C162 198 178 210 198 206 C214 203 222 190 216 178"
            {...solid}
          />
          <path
            d="M198 36 C156 44 132 78 136 116 C139 142 154 158 158 178 C162 198 178 210 198 206 C214 203 222 190 216 178"
            {...primary}
          />
          <path d="M180 72 C156 86 150 114 164 134 C172 146 184 154 188 170" {...paperDetail} />
          <path d="M196 116 C208 114 212 126 202 134" {...fine} />
          <path d="M206 140 C220 140 234 140 248 140" {...primary} />
          {/* Aplat d'accent : le tympan. */}
          <ellipse cx={252} cy={140} rx={7} ry={16} {...accentWash} />
          <ellipse cx={252} cy={140} rx={7} ry={16} {...accent} />
        </>
      );

    /* ------------------------------------------------------------------ */
    case "rhumato":
      return (
        <>
          <path
            d="M184 30 H216 V70 C216 70 234 80 234 94 C234 108 218 114 200 114 C182 114 166 108 166 94 C166 80 184 70 184 70 Z"
            {...solid}
          />
          <path
            d="M184 30 H216 V70 C216 70 234 80 234 94 C234 108 218 114 200 114 C182 114 166 108 166 94 C166 80 184 70 184 70 Z"
            {...primary}
          />
          <path
            d="M184 210 H216 V170 C216 170 234 160 234 146 C234 132 218 126 200 126 C182 126 166 132 166 146 C166 160 184 170 184 170 Z"
            {...solid}
          />
          <path
            d="M184 210 H216 V170 C216 170 234 160 234 146 C234 132 218 126 200 126 C182 126 166 132 166 146 C166 160 184 170 184 170 Z"
            {...primary}
          />
          {/* Aplat d'accent : l'interligne articulaire. */}
          <ellipse cx={200} cy={120} rx={34} ry={11} {...accentWash} />
          <path d="M174 120 C186 112 214 112 226 120" {...accent} />
          <path d="M174 126 C186 132 214 132 226 126" {...accent} />
          <path d="M146 100 C136 112 136 128 146 140" {...fine} />
          <path d="M254 100 C264 112 264 128 254 140" {...fine} />
          <circle cx={146} cy={100} r={2.5} fill="var(--app-primary)" />
          <circle cx={254} cy={140} r={2.5} fill="var(--app-primary)" />
        </>
      );

    /* ------------------------------------------------------------------ */
    case "ortho":
      return (
        <>
          <ellipse cx={192} cy={52} rx={28} ry={18} {...solid} />
          <ellipse cx={192} cy={52} rx={28} ry={18} {...primary} />
          {/* Aplat d'accent : l'épiphyse distale. */}
          <ellipse cx={192} cy={194} rx={30} ry={18} {...accentWash} />
          <ellipse cx={192} cy={194} rx={30} ry={18} {...primary} />
          <path d="M180 62 C174 96 174 152 178 182" {...primary} />
          <path d="M206 62 C212 96 212 152 208 182" {...primary} />
          <path
            d="M164 116 C164 104 178 100 192 100 C206 100 220 104 220 116 C220 128 206 132 192 132 C178 132 164 128 164 116 Z"
            {...primary}
            fill="var(--app-paper)"
          />
          <path d="M176 108 L184 124" {...fine} />
          <path d="M192 104 V128" {...fine} />
          <path d="M208 108 L200 124" {...fine} />
          <path d="M170 116 C180 124 192 108 202 116 C208 120 212 116 216 112" {...accent} />
        </>
      );

    /* ------------------------------------------------------------------ */
    case "gastro": {
      const stomach =
        "M176 56 C146 58 124 80 126 108 C128 136 150 158 176 162 C192 164 202 154 198 144 C192 130 186 118 186 104 C186 88 192 72 194 62 Z";
      return (
        <>
          {/* Aplat d'accent : la lumière du côlon. */}
          <rect x={266} y={104} width={70} height={64} {...accentWash} />
          <path d="M176 30 V56" {...primary} />
          <path d={stomach} {...solid} />
          <path d={stomach} {...primary} />
          <path d="M198 144 C212 150 224 152 236 148" {...primary} />
          <path d="M146 106 C160 96 176 104 186 114" {...accent} />
          <path
            d="M244 200 V92 C244 68 262 52 288 52 H324 C350 52 360 68 360 92 V178"
            {...primary}
          />
          <path
            d="M260 200 V96 C260 80 272 68 290 68 H322 C334 68 344 80 344 96 V178"
            {...primary}
          />
          <path d="M244 116 H260" {...fine} />
          <path d="M244 146 H260" {...fine} />
          <path d="M360 116 H344" {...fine} />
          <path d="M360 146 H344" {...fine} />
          <path d="M288 52 V68" {...fine} />
          <path d="M316 52 V68" {...fine} />
        </>
      );
    }

    /* ------------------------------------------------------------------ */
    case "urgences":
      return (
        <>
          {/* Aplat d'accent : le front du complexe QRS. */}
          <path d="M130 168 L142 206 L154 156 Z" {...accentWash} />
          {/* Forme pleine : la croix. */}
          <path d="M174 44 H226 V72 H254 V124 H226 V152 H174 V124 H146 V72 H174 Z" {...solid} />
          <path d="M174 44 H226 V72 H254 V124 H226 V152 H174 V124 H146 V72 H174 Z" {...primary} />
          <path d="M44 190 H118 L130 168 L142 206 L154 156 L168 190 H356" {...accent} />
        </>
      );

    /* ------------------------------------------------------------------ */
    case "reanimation":
      return (
        <>
          {/* Forme pleine : le capot du moniteur ; l'écran reste en papier. */}
          <rect x={92} y={44} width={216} height={116} rx={14} {...solid} />
          <rect x={92} y={44} width={216} height={116} rx={14} {...primary} />
          <rect
            x={110}
            y={62}
            width={180}
            height={80}
            rx={8}
            {...primary}
            fill="var(--app-paper)"
          />
          {/* Aplat d'accent : la bande de base du tracé. */}
          <rect x={112} y={104} width={176} height={12} {...accentWash} />
          <path d="M120 106 H146 L154 86 L163 122 L172 96 L180 106 H282" {...accent} />
          <circle cx={118} cy={148} r={3} fill="var(--app-paper)" />
          <circle cx={132} cy={148} r={3} fill="var(--app-paper)" />
          <path d="M190 160 V188" {...primary} />
          <path d="M210 160 V188" {...primary} />
          <path d="M166 188 H234" {...primary} />
        </>
      );

    /* ------------------------------------------------------------------ */
    case "ophtalmo":
      return (
        <>
          <path
            d="M72 120 C112 78 166 62 200 62 C234 62 288 78 328 120 C288 162 234 178 200 178 C166 178 112 162 72 120 Z"
            {...primary}
          />
          {/* Forme pleine : l'iris. */}
          <circle cx={200} cy={120} r={34} {...solid} />
          <circle cx={200} cy={120} r={34} {...primary} />
          <circle cx={200} cy={120} r={13} fill="var(--app-paper)" />
          <circle cx={194} cy={112} r={4} fill="var(--app-accent)" />
          <path d="M104 102 C140 74 260 74 296 102" {...fine} />
          {/* Aplat d'accent : la lentille. */}
          <circle cx={334} cy={58} r={21} {...accentWash} />
          <circle cx={334} cy={58} r={21} {...primary} />
          <path d="M334 58 C322 54 316 64 320 74" {...accent} />
          <path d="M334 58 C346 54 352 64 346 74" {...accent} />
          <path d="M334 58 C334 68 328 72 322 70" {...fine} />
          <circle cx={340} cy={64} r={4} fill="var(--app-accent)" />
        </>
      );

    /* ------------------------------------------------------------------ */
    case "stomato": {
      const tooth =
        "M200 44 C164 44 146 56 146 76 C146 92 154 104 160 112 C168 124 168 140 172 164 C174 180 178 196 182 204 C186 210 192 208 194 200 C198 182 198 152 200 148 C202 152 202 182 206 200 C208 208 214 210 218 204 C222 196 226 180 228 164 C232 140 232 124 240 112 C246 104 254 92 254 76 C254 56 236 44 200 44 Z";
      return (
        <>
          {/* Aplat d'accent : l'émail. */}
          <path d={tooth} {...accentWash} />
          <path d={tooth} {...primary} />
          {/* Forme pleine : la chambre pulpaire. */}
          <path
            d="M188 118 C184 134 184 148 186 158 C188 170 192 176 194 184 L200 168 L206 184 C208 176 212 170 214 158 C216 148 216 134 212 118 Z"
            {...solid}
          />
          <path d="M156 74 C180 62 220 62 244 74" {...accent} />
          <path d="M178 88 C176 100 176 108 178 116" {...fine} />
          <path d="M222 88 C224 100 224 108 222 116" {...fine} />
        </>
      );
    }

    /* ------------------------------------------------------------------ */
    case "chirurgie":
      return (
        <>
          {/* Forme pleine : la lame. */}
          <path
            d="M206 96 L244 58 C252 50 264 52 266 62 C268 76 256 92 238 100 L220 108 Z"
            {...solid}
          />
          <path
            d="M206 96 L244 58 C252 50 264 52 266 62 C268 76 256 92 238 100 L220 108 Z"
            {...primary}
          />
          <path d="M214 100 L110 190" {...primary} />
          <path d="M224 112 L120 202" {...primary} />
          {/* Aplat d'accent : le champ opératoire. */}
          <ellipse cx={294} cy={152} rx={44} ry={9} {...accentWash} />
          <path d="M244 150 C270 138 300 158 336 144" {...primary} />
          <path d="M258 144 L254 158" {...accent} />
          <path d="M278 146 L274 160" {...accent} />
          <path d="M300 152 L296 166" {...accent} />
          <path d="M320 147 L316 161" {...accent} />
        </>
      );

    /* ------------------------------------------------------------------ */
    case "neuro":
      return (
        <>
          {/* Aplat d'accent : le cordon médullaire, sous les vertèbres. */}
          <rect x={218} y={100} width={78} height={12} {...accentWash} />
          <path
            d="M104 108 C100 74 128 46 162 48 C196 50 218 74 216 106 C214 136 190 160 160 160 C130 160 107 138 104 108 Z"
            {...solid}
          />
          <path
            d="M104 108 C100 74 128 46 162 48 C196 50 218 74 216 106 C214 136 190 160 160 160 C130 160 107 138 104 108 Z"
            {...primary}
          />
          <path d="M124 84 C140 76 152 88 146 100 C140 112 152 120 166 114" {...paperDetail} />
          <path d="M166 62 C182 56 198 66 192 80 C186 94 200 100 210 90" {...paperDetail} />
          <path d="M122 120 C136 114 148 126 142 138 C136 150 148 156 162 152" {...paperDetail} />
          <circle cx={212} cy={166} r={18} {...fine} />
          <path d="M202 158 C210 154 218 160 214 168" {...fine} />
          <path d="M160 160 C160 178 166 192 172 202" {...primary} />
          <path d="M216 106 H300" {...primary} />
          {[232, 250, 268, 286].map((x) => (
            <path key={x} d={`M${x} 98 V114`} {...fine} />
          ))}
          <path d="M300 106 C316 96 326 90 340 86" {...accent} />
          <path d="M300 106 C316 112 326 120 340 124" {...accent} />
          <circle cx={342} cy={85} r={3.5} fill="var(--app-accent)" />
          <circle cx={342} cy={125} r={3.5} fill="var(--app-accent)" />
        </>
      );

    /* ------------------------------------------------------------------ */
    default:
      return (
        <>
          {/* Aplat d'accent : les olives. */}
          <circle cx={170} cy={38} r={5} {...accentWash} />
          <circle cx={230} cy={38} r={5} {...accentWash} />
          {/* Forme pleine : le pavillon. */}
          <circle cx={200} cy={158} r={24} {...solid} />
          <circle cx={200} cy={158} r={24} {...primary} />
          <circle cx={200} cy={158} r={9} fill="var(--app-paper)" />
          <path d="M200 134 C200 106 200 86 200 72" {...primary} />
          <path d="M200 72 C200 56 182 52 172 40" {...primary} />
          <path d="M200 72 C200 56 218 52 228 40" {...primary} />
          <circle cx={170} cy={38} r={5} {...fine} />
          <circle cx={230} cy={38} r={5} {...fine} />
        </>
      );
  }
}

export type SpecialtyCoverProps = {
  /** Variante explicite (prioritaire sur `specialty`). */
  variant?: SpecialtyVariant;
  /** Libellé de spécialité résolu via `resolveSpecialtyVariant`. */
  specialty?: string;
  /**
   * Variation déterministe de la marque de planche. Laisser indéfini pour une
   * planche strictement stable (cas de `/nosographie`).
   */
  seed?: number;
  /** Illustration purement décorative (par défaut) : masquée aux lecteurs d'écran. */
  decorative?: boolean;
  /** Titre accessible quand `decorative` est faux. */
  title?: string;
  className?: string;
};

/**
 * Planche de spécialité au format atlas (400 × 240, fond papier).
 *
 * Aucun débordement : le SVG est en `meet` et le viewBox conserve ses marges,
 * donc la composition reste contenue quel que soit le gabarit hôte.
 */
export function SpecialtyCover({
  variant,
  specialty,
  seed,
  decorative = true,
  title,
  className,
}: SpecialtyCoverProps) {
  const resolved = variant ?? resolveSpecialtyVariant(specialty);
  const label = title ?? SPECIALTY_VARIANT_LABELS[resolved];
  const trame = TRAME[resolved];
  // Identifiant unique : plusieurs planches cohabitent dans la même page, un
  // `id` fixe ferait résoudre le motif de la première carte pour toutes.
  const patternId = `plate-dots-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  return (
    <svg
      viewBox="0 0 400 240"
      preserveAspectRatio="xMidYMid meet"
      className={className}
      role={decorative ? undefined : "img"}
      aria-hidden={decorative ? true : undefined}
      aria-label={decorative ? undefined : label}
      focusable="false"
    >
      {decorative ? null : <title>{label}</title>}
      <defs>
        <pattern id={patternId} width={7} height={7} patternUnits="userSpaceOnUse">
          <circle cx={1.6} cy={1.6} r={0.9} fill="var(--app-primary)" fillOpacity={0.08} />
        </pattern>
      </defs>
      <rect x={0} y={0} width={400} height={240} fill="var(--app-paper)" />
      <rect x={trame.x} y={trame.y} width={trame.w} height={trame.h} fill={`url(#${patternId})`} />
      <PlateFrame variant={resolved} />
      <CoverArt variant={resolved} />
      <PlateMark variation={coverVariation(seed)} />
    </svg>
  );
}
