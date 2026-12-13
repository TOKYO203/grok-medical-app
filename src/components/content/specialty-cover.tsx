/**
 * Couverture illustrée d'un contenu (Lot 17).
 *
 * Une BANQUE de quinze illustrations dessinées à la main en vectoriel local
 * (aucune dépendance, aucun binaire) couvre tout le catalogue : dix spécialités
 * cliniques, une fiche générique, puis les quatre natures de contenu (lecture,
 * cas, démarche, outil). Le dessin est en 400 × 240, cadre large qui se recadre
 * proprement en bande de carte (`h-24`), en médaillon rond ou en planche 72 px.
 *
 * Contraintes tenues ici :
 *  - **tokens uniquement** (`--app-primary`, `--app-accent`, `--app-gold`,
 *    `--app-paper`) : aucun hexadécimal, donc le dessin suit les six thèmes ;
 *  - **aucune animation** ni `transition` : rien à désactiver sous
 *    `prefers-reduced-motion` ;
 *  - **variation déterministe** : miroir, décalage borné (1,5 px) et opacité du
 *    groupe (0,9 / 1) dérivés du `seed` par `coverVariant` (FNV-1a) — même
 *    couverture au rendu serveur et à l'hydratation, aucun tirage au sort ;
 *  - **décoratif par défaut** (`aria-hidden`) : le nom accessible vient du lien
 *    ou du titre qui porte la carte. `decorative={false}` expose au contraire un
 *    `role="img"` décrit, pour les usages non décoratifs.
 *
 * Le focus de chaque dessin est gardé dans la zone centrale (x ≈ 85–315,
 * y ≈ 60–180) : c'est elle qui survit au recadrage `slice` de la bande 96 px et
 * du médaillon rond.
 */
import { DeckIcon } from "@/components/deck-icon";
import { cn } from "@/lib/utils";
import {
  coverTransform,
  coverVariant,
  specialtyToVariant,
  type SpecialtyCoverSeed,
  type SpecialtyVariant,
} from "./specialty-variant";

/** Description accessible, utilisée seulement quand `decorative={false}`. */
const VARIANT_LABEL: Record<SpecialtyVariant, string> = {
  cardio: "Cœur et tracé électrocardiographique",
  pneumo: "Arborisation bronchique et poumons",
  infectio: "Virion et bacille",
  "gyn-obs": "Utérus, trompes et grossesse",
  pediatrie: "Enfant et courbe de croissance",
  neuro: "Encéphale et axone myélinisé",
  nephro: "Rein et néphron",
  digestif: "Estomac et cadre colique",
  uro: "Reins, uretères et vessie",
  "sante-publique": "Croix médicale et population",
  generique: "Fiche à coin corné",
  lecture: "Livre ouvert et signet",
  cas: "Dossier clinique et stéthoscope",
  demarche: "Chemin en trois étapes",
  outil: "Calculatrice et cadran",
};

/**
 * Fond commun : papier très dilué + deux halos teintés. Volontairement très
 * discrets pour rester lisibles sur une carte claire comme sombre.
 */
function CoverBackdrop() {
  return (
    <>
      <rect width="400" height="240" fill="var(--app-paper)" opacity="0.18" />
      <circle cx="338" cy="34" r="78" fill="var(--app-accent)" opacity="0.08" />
      <circle cx="52" cy="208" r="86" fill="var(--app-gold)" opacity="0.07" />
    </>
  );
}

/**
 * Les quinze dessins. Chaque variante part du même groupe de style (trait
 * primaire 2,6 px, extrémités arrondies) et se distingue par sa composition,
 * jamais par une couleur codée en dur.
 */
function CoverArt({ variant }: { variant: SpecialtyVariant }) {
  switch (variant) {
    /* ── Cœur + tracé ECG ─────────────────────────────────────────────── */
    case "cardio":
      return (
        <g
          fill="none"
          stroke="var(--app-primary)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M200 158c-26-18-46-37-46-57 0-15 11-25 25-25 9 0 17 5 21 12 4-7 12-12 21-12 14 0 25 10 25 25 0 20-20 39-46 57Z" />
          <path d="M186 114c-5 4-6 10-3 15" stroke="var(--app-accent)" strokeWidth="2.2" opacity="0.7" />
          <path
            d="M52 168H118l10-12 10 20 9-14 8 6h50l12-28 12 36 10-18h62"
            stroke="var(--app-gold)"
            strokeWidth="2.4"
            opacity="0.85"
          />
          <circle cx="229" cy="138" r="3.6" fill="var(--app-gold)" stroke="none" />
        </g>
      );

    /* ── Arborisation bronchique ──────────────────────────────────────── */
    case "pneumo":
      return (
        <g
          fill="none"
          stroke="var(--app-primary)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M182 94C160 88 140 100 134 122C128 144 134 162 146 168C156 173 166 166 171 154C177 139 179 116 182 94Z" />
          <path d="M218 94C240 88 260 100 266 122C272 144 266 162 254 168C244 173 234 166 229 154C223 139 221 116 218 94Z" />
          <path d="M200 46V98" />
          <g stroke="var(--app-accent)" strokeWidth="2.2">
            <path d="M200 98C192 104 184 112 176 122" />
            <path d="M200 98C208 104 216 112 224 122" />
            <path d="M176 122C168 132 162 142 158 152" opacity="0.8" />
            <path d="M176 122C172 134 170 146 172 156" opacity="0.8" />
            <path d="M224 122C232 132 238 142 242 152" opacity="0.8" />
            <path d="M224 122C228 134 230 146 228 156" opacity="0.8" />
            <path d="M192 56h16M192 66h16M192 76h16" strokeWidth="1.8" opacity="0.45" />
          </g>
          <circle cx="200" cy="98" r="3.4" fill="var(--app-gold)" stroke="none" />
        </g>
      );

    /* ── Virion + bacille ────────────────────────────────────────────── */
    case "infectio":
      return (
        <g
          fill="none"
          stroke="var(--app-primary)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="152" cy="120" r="40" />
          <circle cx="152" cy="120" r="22" stroke="var(--app-accent)" strokeWidth="2.2" opacity="0.7" />
          <circle cx="152" cy="120" r="8" fill="var(--app-gold)" stroke="none" opacity="0.9" />
          <g stroke="var(--app-accent)" strokeWidth="2.4">
            <path d="M192 120h12M186.6 140l10.3 6M172 154.6l6 11.4M152 160v12M132 154.6l-6 11.4M117.4 140l-10.3 6M112 120H100M117.4 100l-10.3-6M132 85.4l-6-11.4M152 80V68M172 85.4l6-11.4M186.6 100l10.3-6" />
          </g>
          <g transform="rotate(-14 280 128)">
            <rect x="242" y="112" width="76" height="30" rx="15" />
            <path d="M280 112v30" stroke="var(--app-accent)" strokeWidth="2.2" opacity="0.55" />
            <path d="M242 122c-10-2-14-8-18-7M318 136c10 2 14 8 18 7" stroke="var(--app-accent)" strokeWidth="2.2" />
            <circle cx="258" cy="127" r="2.6" fill="var(--app-gold)" stroke="none" />
            <circle cx="302" cy="127" r="2.6" fill="var(--app-gold)" stroke="none" />
          </g>
        </g>
      );

    /* ── Utérus / trompes + grossesse ────────────────────────────────── */
    case "gyn-obs":
      return (
        <g
          fill="none"
          stroke="var(--app-primary)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M200 78c-14 0-24 8-24 18 0 8 6 12 10 16 6 6 8 14 8 22h12c0-8 2-16 8-22 4-4 10-8 10-16 0-10-10-18-24-18Z" />
          <path d="M192 136h16v12h-16z" />
          <path d="M176 96C162 90 150 84 140 80" stroke="var(--app-accent)" strokeWidth="2.2" />
          <path d="M224 96C238 90 250 84 260 80" stroke="var(--app-accent)" strokeWidth="2.2" />
          <path d="M140 80l-8-4M140 80l-2-8M140 80l-9 3" stroke="var(--app-accent)" strokeWidth="1.8" opacity="0.8" />
          <path d="M260 80l8-4M260 80l2-8M260 80l9 3" stroke="var(--app-accent)" strokeWidth="1.8" opacity="0.8" />
          <ellipse cx="128" cy="74" rx="12" ry="8" stroke="var(--app-accent)" strokeWidth="2.2" />
          <ellipse cx="272" cy="74" rx="12" ry="8" stroke="var(--app-accent)" strokeWidth="2.2" />
          <circle cx="292" cy="118" r="26" fill="var(--app-accent)" opacity="0.1" stroke="var(--app-accent)" strokeWidth="1.6" />
          <circle cx="288" cy="108" r="7" stroke="var(--app-gold)" strokeWidth="2.2" />
          <path d="M288 115c7 2 10 9 8 15-1 5-6 8-11 7" stroke="var(--app-gold)" strokeWidth="2.2" />
        </g>
      );

    /* ── Enfant + courbe de croissance ───────────────────────────────── */
    case "pediatrie":
      return (
        <g
          fill="none"
          stroke="var(--app-primary)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="146" cy="94" r="17" />
          <path d="M146 111c-9 0-15 7-15 16v16h30v-16c0-9-6-16-15-16Z" />
          <path d="M132 120l-12 14M160 120l12 14" stroke="var(--app-accent)" strokeWidth="2.2" />
          <path d="M138 143v22M154 143v22" />
          <path d="M133 163h10M149 163h10" stroke="var(--app-accent)" strokeWidth="2.2" />
          <path d="M220 166V76M220 166h96" stroke="var(--app-accent)" strokeWidth="2" opacity="0.55" />
          <path d="M232 156C250 150 262 136 276 126C288 117 300 104 312 94" stroke="var(--app-accent)" strokeWidth="2.4" />
          <circle cx="232" cy="156" r="3.2" fill="var(--app-gold)" stroke="none" />
          <circle cx="258" cy="142" r="3.2" fill="var(--app-gold)" stroke="none" />
          <circle cx="282" cy="122" r="3.2" fill="var(--app-gold)" stroke="none" />
          <circle cx="306" cy="100" r="3.2" fill="var(--app-gold)" stroke="none" />
        </g>
      );

    /* ── Encéphale + axone myélinisé ─────────────────────────────────── */
    case "neuro":
      return (
        <g
          transform="translate(0 16)"
          fill="none"
          stroke="var(--app-primary)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M200 62c-16-10-36-6-44 8-8 14-4 26 6 34-2 10 4 20 14 22 8 2 16-2 20-9 3-5 4-11 4-18V62Z" />
          <path d="M200 62c16-10 36-6 44 8 8 14 4 26-6 34 2 10-4 20-14 22-8 2-16-2-20-9-3-5-4-11-4-18V62Z" />
          <path d="M200 62v55" stroke="var(--app-accent)" strokeWidth="1.8" opacity="0.5" />
          <path d="M176 80c-6 4-8 12-5 18M166 106c-2 8 3 14 10 15" stroke="var(--app-accent)" strokeWidth="1.8" opacity="0.6" />
          <path d="M224 80c6 4 8 12 5 18M234 106c2 8-3 14-10 15" stroke="var(--app-accent)" strokeWidth="1.8" opacity="0.6" />
          <path d="M250 140h56" stroke="var(--app-primary)" strokeWidth="2.2" />
          <rect x="258" y="135" width="14" height="10" rx="5" stroke="var(--app-accent)" strokeWidth="2" />
          <rect x="278" y="135" width="14" height="10" rx="5" stroke="var(--app-accent)" strokeWidth="2" />
          <path d="M306 140l12-9M306 140h12M306 140l12 9" stroke="var(--app-gold)" strokeWidth="2.2" />
        </g>
      );

    /* ── Rein + néphron ──────────────────────────────────────────────── */
    case "nephro":
      return (
        <g
          fill="none"
          stroke="var(--app-primary)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <g transform="translate(22 18) scale(0.85)">
            <path d="M160 66C130 66 106 90 106 120C106 150 130 174 160 174C170 174 178 166 178 156C178 150 174 146 170 142C182 132 182 108 170 98C174 94 178 90 178 84C178 74 170 66 160 66Z" />
          </g>
          <path d="M238 84h18" stroke="var(--app-accent)" strokeWidth="2.2" />
          <circle cx="278" cy="84" r="16" />
          <path d="M270 84c3-6 8-6 10 0s7 6 10 0" stroke="var(--app-accent)" strokeWidth="2" />
          <circle cx="278" cy="84" r="3.2" fill="var(--app-gold)" stroke="none" />
          <path
            d="M294 90C310 100 292 112 300 124C308 136 292 148 300 160C306 168 300 176 288 176C276 176 270 168 276 160"
            stroke="var(--app-accent)"
            strokeWidth="2.2"
          />
          <path d="M276 160v14" stroke="var(--app-accent)" strokeWidth="2.2" opacity="0.7" />
        </g>
      );

    /* ── Estomac + cadre colique ─────────────────────────────────────── */
    case "digestif":
      return (
        <g
          fill="none"
          stroke="var(--app-primary)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M158 66C136 70 120 90 122 116C124 144 146 166 174 166C188 166 198 158 198 146C198 138 192 132 184 132C176 132 170 138 166 144C160 152 152 152 148 146C142 136 144 118 152 106C160 94 172 86 180 78C184 74 182 68 174 66C168 64 162 64 158 66Z" />
          <path d="M198 146c10-2 18 2 24 10" stroke="var(--app-accent)" strokeWidth="2.2" />
          <path d="M236 170V92c0-12 10-20 22-20h42v66c0 12 8 20 18 20" />
          <path d="M236 114h10M236 132h10M236 150h10" stroke="var(--app-accent)" strokeWidth="1.8" opacity="0.5" />
          <path d="M266 72v9M286 72v9" stroke="var(--app-accent)" strokeWidth="1.8" opacity="0.5" />
          <circle cx="318" cy="158" r="3.2" fill="var(--app-gold)" stroke="none" />
        </g>
      );

    /* ── Reins / uretères / vessie ───────────────────────────────────── */
    case "uro":
      return (
        <g
          fill="none"
          stroke="var(--app-primary)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <g transform="translate(48 22) scale(0.6)">
            <path d="M160 66C130 66 106 90 106 120C106 150 130 174 160 174C170 174 178 166 178 156C178 150 174 146 170 142C182 132 182 108 170 98C174 94 178 90 178 84C178 74 170 66 160 66Z" />
          </g>
          <g transform="translate(400 0) scale(-1 1)">
            <g transform="translate(48 22) scale(0.6)">
              <path d="M160 66C130 66 106 90 106 120C106 150 130 174 160 174C170 174 178 166 178 156C178 150 174 146 170 142C182 132 182 108 170 98C174 94 178 90 178 84C178 74 170 66 160 66Z" />
            </g>
          </g>
          <path d="M150 124C146 134 154 142 166 148C174 151 180 152 184 153" stroke="var(--app-accent)" strokeWidth="2.2" />
          <path d="M250 124C254 134 246 142 234 148C226 151 220 152 216 153" stroke="var(--app-accent)" strokeWidth="2.2" />
          <path d="M176 150h48c6 0 10 6 10 12v6c0 8-6 12-14 12h-40c-8 0-14-4-14-12v-6c0-6 4-12 10-12Z" />
          <path d="M200 180v14" stroke="var(--app-accent)" strokeWidth="2.2" opacity="0.7" />
          <circle cx="200" cy="164" r="3.2" fill="var(--app-gold)" stroke="none" />
        </g>
      );

    /* ── Croix + population ──────────────────────────────────────────── */
    case "sante-publique":
      return (
        <g
          fill="none"
          stroke="var(--app-primary)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <g transform="translate(0 8)">
            <rect x="118" y="58" width="68" height="68" rx="16" />
            <path
              d="M146 76h12v12h12v12h-12v12h-12v-12h-12v-12h12z"
              fill="var(--app-accent)"
              stroke="none"
              opacity="0.9"
            />
          </g>
          <circle cx="272" cy="108" r="56" stroke="var(--app-accent)" strokeWidth="1.6" strokeDasharray="4 9" opacity="0.3" />
          <g strokeWidth="2.2">
            <g transform="translate(238 84)">
              <circle cx="0" cy="-4" r="5" />
              <path d="M-9 10c0-5 4-8 9-8s9 3 9 8" />
            </g>
            <g transform="translate(272 106)" stroke="var(--app-gold)">
              <circle cx="0" cy="-4" r="5" />
              <path d="M-9 10c0-5 4-8 9-8s9 3 9 8" />
            </g>
            <g transform="translate(306 84)">
              <circle cx="0" cy="-4" r="5" />
              <path d="M-9 10c0-5 4-8 9-8s9 3 9 8" />
            </g>
            <g transform="translate(252 136)" stroke="var(--app-gold)">
              <circle cx="0" cy="-4" r="5" />
              <path d="M-9 10c0-5 4-8 9-8s9 3 9 8" />
            </g>
            <g transform="translate(292 136)">
              <circle cx="0" cy="-4" r="5" />
              <path d="M-9 10c0-5 4-8 9-8s9 3 9 8" />
            </g>
          </g>
        </g>
      );

    /* ── Fiche à coin corné ──────────────────────────────────────────── */
    case "generique":
      return (
        <g
          fill="none"
          stroke="var(--app-primary)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M140 70h68l30 30v62c0 6-4 10-10 10h-88c-6 0-10-4-10-10V80c0-6 4-10 10-10Z" />
          <path d="M208 70v24c0 4 4 6 8 6h22" stroke="var(--app-accent)" strokeWidth="2.2" />
          <path d="M150 118h48M150 132h48M150 146h30" stroke="var(--app-accent)" strokeWidth="2" opacity="0.55" />
          <circle cx="204" cy="158" r="6" fill="var(--app-gold)" stroke="none" opacity="0.9" />
        </g>
      );

    /* ── Livre + signet ──────────────────────────────────────────────── */
    case "lecture":
      return (
        <g
          fill="none"
          stroke="var(--app-primary)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M200 84c-16-10-36-12-54-8v92c18-4 38-2 54 8" />
          <path d="M200 84c16-10 36-12 54-8v92c-18-4-38-2-54 8" />
          <path d="M200 84v92" stroke="var(--app-accent)" strokeWidth="1.8" opacity="0.45" />
          <path d="M164 104h20M164 116h20M164 128h14" stroke="var(--app-accent)" strokeWidth="1.8" opacity="0.55" />
          <path d="M234 106h18M234 118h18M234 130h12" stroke="var(--app-accent)" strokeWidth="1.8" opacity="0.55" />
          <path d="M210 80v46l9-7 9 7V80z" fill="var(--app-gold)" stroke="none" opacity="0.9" />
        </g>
      );

    /* ── Dossier + stéthoscope ───────────────────────────────────────── */
    case "cas":
      return (
        <g
          fill="none"
          stroke="var(--app-primary)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M100 78c0-6 4-10 10-10h38l12 14h76c6 0 10 4 10 10v76c0 6-4 10-10 10H110c-6 0-10-4-10-10Z" />
          <path d="M100 100h146" stroke="var(--app-accent)" strokeWidth="2" opacity="0.45" />
          <g transform="translate(0 6)">
            <path d="M268 66c0 20 10 32 24 32s24-12 24-32" />
            <path d="M292 100v26" />
            <circle cx="292" cy="142" r="16" />
            <circle cx="292" cy="142" r="7" stroke="var(--app-accent)" strokeWidth="2.2" />
            <circle cx="268" cy="62" r="3.2" fill="var(--app-gold)" stroke="none" />
            <circle cx="316" cy="62" r="3.2" fill="var(--app-gold)" stroke="none" />
          </g>
        </g>
      );

    /* ── Chemin en trois étapes ──────────────────────────────────────── */
    case "demarche":
      return (
        <g
          fill="none"
          stroke="var(--app-primary)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path
            d="M96 164C136 164 148 100 200 100s64 64 104 64"
            stroke="var(--app-accent)"
            strokeWidth="3"
            strokeDasharray="2 10"
            opacity="0.7"
          />
          <circle cx="96" cy="164" r="11" />
          <circle cx="96" cy="164" r="4.5" fill="var(--app-gold)" stroke="none" />
          <circle cx="200" cy="100" r="13" />
          <circle cx="200" cy="100" r="6" fill="var(--app-gold)" stroke="none" />
          <circle cx="304" cy="164" r="11" />
          <circle cx="304" cy="164" r="4.5" stroke="var(--app-accent)" strokeWidth="2.2" />
        </g>
      );

    /* ── Calculatrice + cadran ───────────────────────────────────────── */
    case "outil":
    default:
      return (
        <g
          fill="none"
          stroke="var(--app-primary)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="108" y="70" width="96" height="100" rx="12" />
          <rect x="122" y="82" width="68" height="20" rx="6" stroke="var(--app-accent)" strokeWidth="2" opacity="0.55" />
          <g strokeWidth="2">
            <rect x="122" y="106" width="12" height="12" rx="3" />
            <rect x="144" y="106" width="12" height="12" rx="3" />
            <rect x="166" y="106" width="12" height="12" rx="3" />
            <rect x="122" y="126" width="12" height="12" rx="3" />
            <rect x="144" y="126" width="12" height="12" rx="3" />
            <rect x="166" y="126" width="12" height="12" rx="3" />
            <rect x="122" y="146" width="12" height="12" rx="3" />
            <rect x="144" y="146" width="12" height="12" rx="3" />
          </g>
          <rect x="166" y="146" width="12" height="12" rx="3" fill="var(--app-gold)" stroke="none" />
          <path d="M244 146a36 36 0 0 1 72 0" />
          <path d="M280 146l20-24" stroke="var(--app-accent)" strokeWidth="2.4" />
          <circle cx="280" cy="146" r="4" fill="var(--app-gold)" stroke="none" />
          <path d="M280 106v-8M248 128l-6-6M312 128l6-6" stroke="var(--app-accent)" strokeWidth="1.8" opacity="0.5" />
        </g>
      );
  }
}

export function SpecialtyCover({
  specialty,
  variant,
  seed,
  glyph,
  icon,
  className,
  decorative = true,
}: {
  /** Spécialité brute du catalogue — résolue par `specialtyToVariant`. */
  specialty?: string;
  /** Variante explicite : prioritaire sur `specialty`. */
  variant?: SpecialtyVariant;
  /** Id (ou titre) du contenu : pilote la variation, stable SSR/client. */
  seed?: SpecialtyCoverSeed;
  /** Glyphe superposé (emoji) — optionnel, jamais utilisé par les cartes. */
  glyph?: string;
  /** Nom d'icône `DeckIcon` quand aucun emoji n'est fourni. */
  icon?: string;
  /** Classes de la couverture (taille, rayon, teinte) fournies par l'appelant. */
  className?: string;
  /**
   * `true` (défaut) : purement décoratif, masqué aux technologies d'assistance.
   * `false` : exposé comme image avec un libellé décrivant le dessin.
   */
  decorative?: boolean;
}) {
  const resolved = variant ?? specialtyToVariant(specialty);
  const metrics = coverVariant(seed);
  const hasBadge = Boolean(glyph ?? icon);

  return (
    <span
      role={decorative ? undefined : "img"}
      aria-hidden={decorative ? true : undefined}
      aria-label={decorative ? undefined : VARIANT_LABEL[resolved]}
      data-specialty-cover={resolved}
      data-specialty-cover-mirrored={metrics.mirrored ? "true" : "false"}
      data-specialty-cover-opacity={metrics.backdropOpacity}
      className={cn("relative isolate block overflow-hidden", className)}
    >
      <svg
        viewBox="0 0 400 240"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        focusable="false"
        className="pointer-events-none absolute inset-0 size-full"
        style={{
          opacity: metrics.backdropOpacity,
          transform: coverTransform(metrics),
        }}
      >
        <CoverBackdrop />
        <CoverArt variant={resolved} />
      </svg>
      {hasBadge ? (
        <span className="relative z-10 flex size-full items-center justify-center">
          {glyph ? <span className="text-lg">{glyph}</span> : <DeckIcon name={icon ?? "book"} />}
        </span>
      ) : null}
    </span>
  );
}
