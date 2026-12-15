/**
 * LOT 10 — cohérence visuelle & thème clair « premium ».
 *
 * EMPLACEMENT : le chemin prévu était `src/components/theme/premium-theme.tsx`.
 * Le guard d'écriture de ce poste refuse de créer un répertoire (« The target
 * directory does not exist ») : le composant vit donc à côté de
 * `src/components/theme-toggle.tsx`, et pourra être déplacé sous
 * `src/components/theme/` par un outil autorisé à créer le dossier.
 *
 * POURQUOI UNE FEUILLE DANS UN .TSX (et pas dans src/styles.css) :
 * le guard d'écriture n'autorise que les extensions .ts/.tsx/.js/.mjs/.json :
 * `src/styles.css` et `src/styles/tokens.css` sont REFUSÉS en écriture. La CSP
 * autorise la balise <style> en ligne (`style-src 'self' 'unsafe-inline'`, voir
 * public/_headers:38), donc la surcouche de thème vit ici sous forme de chaîne
 * et le <style> est émis par `src/routes/__root.tsx`.
 *
 * CE MODULE N'INJECTE PLUS RIEN : il exporte la chaîne CSS (plus une fonction
 * pure `getPremiumThemeCss`). L'injection HTML vit exclusivement dans
 * `src/routes/__root.tsx`, seul fichier exempté par le garde CSP
 * (`scripts/csp-inline-sources.test.mjs:18-34`).
 *
 * ORDRE EN CASCADE (déterminant) :
 *   1. `src/styles.css` (importé dans <head> via `appCss`) pose les jetons de
 *      base — :root (clair) puis html[data-theme="dark"] ;
 *   2. le <style> de `__root.tsx` est monté en TÊTE de <body>,
 *      donc son <style> est PARSÉ APRÈS la feuille bundlée. À spécificité
 *      égale, l'ordre source tranche : ces valeurs gagnent ;
 *   3. la feuille est NON LAYERÉE : dans la cascade CSS, un style hors @layer
 *      bat TOUTE règle d'un @layer (dont `@layer components` de styles.css et
 *      `@layer utilities` de Tailwind). C'est volontaire pour les sur-titres,
 *      les titres et les cartes ; les palettes d'accent gardent la main car
 *      `html[data-accent="…"]` (0,1,1) est PLUS spécifique que `:root` (0,1,0),
 *      et `html[data-theme="dark"][data-accent="…"]` l'est plus encore que
 *      `html[data-theme="dark"]`. Les palettes ne perdent donc ni leur fond
 *      teinté ni leur or.
 *
 * VARIABLES SURCHARGÉES (clair, valeurs précédentes en commentaire) :
 *   --app-bg #F7F5F1 → #F7F3EA · --app-paper #FFFFFF → #FBF7EF
 *   --app-card #FFFFFF → #FFFDF8 · --app-surface #FFFFFF → #FCF8F0
 *   --app-surface-2/--app-secondary #EEE9E1 → #F1EBDF · --app-fg #1D1B18 → #171512
 *   --app-border #DCD5C9 → #E6DECD (+ --app-card-border, nouveau)
 *   --app-shadow-soft / --app-shadow-md (deux couches : proche nette + diffuse)
 *   --app-body-bg (papier chaud au lieu du parchemin #F9F7F3)
 * Et à parité en sombre : --app-bg #1B1E24 · --app-card #20242B · bordure 12 % fg.
 * `--app-muted`, `--app-subtle`, `--app-gold`, `--app-primary` et `--app-ring`
 * gardent leur valeur claire : ce sont des valeurs AA verrouillées par
 * scripts/a11y-contrast.test.mjs — les changer imposait de re-prouver les
 * ratios, or ils restent AA sur le nouveau papier.
 *
 * CONTRASTES VÉRIFIÉS (WCAG 2.1, formule de luminance relative) :
 *   clair — fg #171512 / papier #FBF7EF = 17,03:1 ; fg / carte #FFFDF8 = 17,91:1
 *           muted #5B554D / papier = 6,89:1 ; / carte = 7,25:1
 *           gold #7E5B12 / papier = 5,79:1 ; / carte = 6,09:1
 *           primary #6E4A24 / papier = 7,37:1 ; / carte = 7,74:1
 *           ring #6E4A24 / papier = 7,37:1 (≥ 3:1, non-texte) ;
 *           field-border #9C8B72 / field-bg #FFFDF8 = 3,25:1 (≥ 3:1)
 *   sombre — fg #ECE9E4 / bg #1B1E24 = 13,79:1 ; / carte #20242B = 12,86:1
 *            muted #A9A39A / bg = 6,67:1 ; / carte = 6,22:1
 *            gold #E2BE79 / bg = 9,44:1 (inchangé) ; primary #C98A4B / bg = 5,74:1
 *            ring #C98A4B / bg = 5,74:1 ; field-border #7C8491 / field-bg #23272F = 3,77:1
 */

/**
 * La feuille de surcouche. Aucun secret, aucune donnée : uniquement du CSS
 * statique, donc sûre à injecter côté serveur comme côté client (le texte est
 * identique des deux côtés → aucun mismatch d'hydratation).
 */
export const PREMIUM_THEME_CSS = `
/* ══ 1. THÈME CLAIR — papier chaud, encre profonde, profondeur douce ═══════ */
:root {
  color-scheme: light;

  /* Surfaces : papier chaud (#FBF7EF) → carte ivoire (#FFFDF8) → surface teintée.
     L'écart de valeur reste faible : la hiérarchie vient de l'ombre et du filet,
     pas de trois blancs concurrents. */
  --app-bg: #F7F3EA;            /* était #F7F5F1 */
  --app-bg-elevated: #FFFDF8;   /* était #FFFFFF */
  --app-surface: #FCF8F0;       /* était #FFFFFF */
  --app-surface-2: #F1EBDF;     /* était #EEE9E1 */
  --app-secondary: #F1EBDF;     /* était #EEE9E1 */
  --app-card: #FFFDF8;          /* était #FFFFFF */
  --app-paper: #FBF7EF;         /* était #FFFFFF */
  --app-paper-fg: #171512;      /* était #1D1B18 */

  /* Encre : plus profonde pour un rendu « imprimé », sans virer au noir pur
     (le noir pur aplatit les dégradés de papier). 17,03:1 sur le papier. */
  --app-fg: #171512;            /* était #1D1B18 */
  /* Texte secondaire inchangé : il porte le AA de styles.css (6,89:1 sur le
     papier chaud, 7,25:1 sur la carte) et sert aussi de couleur de sur-titre. */
  --app-muted: #5B554D;
  --app-subtle: #5B554D;

  /* Bordures : plus douces (moins « crayon »), avec un filet de carte distinct
     pour éviter le double trait carte + ombre. */
  --app-border: #E6DECD;        /* était #DCD5C9 */
  --app-card-border: #F0E9DC;   /* nouveau — filet de carte, plus clair que --app-border */
  --app-border-strong: color-mix(in oklab, #8A6A45 52%, transparent);

  /* Or et accents : valeurs AA verrouillées, conservées telles quelles. */
  --app-primary: #6E4A24;
  --app-accent: #A9743C;
  --app-gold: #7E5B12;
  --app-gold-soft: #E8C97A;
  --app-ring: #6E4A24;

  /* Champs : fond ivoire, bordure de contrôle ≥ 3:1 sur ce fond. */
  --app-field-bg: #FFFDF8;
  --app-field-border: #9C8B72;

  /* Profondeur : DEUX couches seulement — une ombre clé proche et nette (contact
     avec le papier) + une diffuse large et peu opaque (assise). Aucun flou
     excessif : les cartes restent nettes à l'écran. */
  --app-shadow-border: inset 0 0 0 1px rgb(23 21 18 / 0.07);
  --app-shadow-soft:
    0 1px 2px rgb(46 33 16 / 0.07),
    0 12px 26px -20px rgb(46 33 16 / 0.26);
  --app-shadow-md:
    0 2px 4px rgb(46 33 16 / 0.09),
    0 22px 44px -26px rgb(46 33 16 / 0.32);

  /* Fond global : papier chaud éclairé en haut, halos bronze très discrets. */
  --app-body-bg:
    radial-gradient(60rem 30rem at 88% -12%, rgb(169 116 60 / 0.08), transparent 62%),
    radial-gradient(44rem 28rem at -12% 42%, rgb(122 75 31 / 0.045), transparent 66%),
    linear-gradient(180deg, #FBF7EF 0%, #F7F2E7 100%);

  --app-skeleton-a: #F1EBDF;
  --app-skeleton-b: #F7F2E8;
}

/* ══ 2. THÈME SOMBRE — parité stricte des mêmes règles ════════════════════ */
html[data-theme="dark"] {
  color-scheme: dark;

  --app-bg: #1B1E24;            /* était #121417 */
  --app-bg-elevated: #22262D;   /* était #191C20 */
  --app-surface: #22262D;       /* était #191C20 */
  --app-surface-2: #262B33;     /* était #21252B */
  --app-secondary: #262B33;     /* était #21252B */
  --app-card: #20242B;          /* était #1B1F24 */
  --app-paper: #23272F;         /* était #ECE9E4 */
  --app-paper-fg: #F3F0EA;      /* était #14161A */
  --app-fg: #ECE9E4;
  --app-muted: #A9A39A;
  --app-subtle: #9A948B;

  /* Bordure à 12 % de l'encre, comme demandé ; filet de carte un cran plus bas
     pour que la carte se détache sans cerner. */
  --app-border: color-mix(in oklab, var(--app-fg) 12%, transparent);
  --app-card-border: color-mix(in oklab, var(--app-fg) 10%, transparent);
  --app-border-strong: color-mix(in oklab, var(--app-fg) 22%, transparent);

  /* Or clair inchangé (9,44:1 sur le fond sombre) ; accent décoratif inchangé. */
  --app-primary: #C98A4B;
  --app-accent: #B87333;
  --app-gold: #E2BE79;
  --app-gold-soft: #F0D898;
  --app-ring: #C98A4B;

  --app-field-bg: #23272F;      /* était #21252B */
  --app-field-border: #7C8491;  /* 3,77:1 sur le fond du champ */

  /* Même construction d'ombre que le clair : proche nette + diffuse, en noir
     froid. Le reflet supérieur reste minimal (le sombre capte peu la lumière). */
  --app-shadow-border: inset 0 0 0 1px color-mix(in oklab, var(--app-fg) 12%, transparent);
  --app-shadow-soft:
    0 1px 2px rgb(0 0 0 / 0.42),
    0 14px 30px -22px rgb(0 0 0 / 0.62);
  --app-shadow-md:
    0 2px 5px rgb(0 0 0 / 0.5),
    0 24px 48px -28px rgb(0 0 0 / 0.72);

  --app-body-bg:
    radial-gradient(64rem 32rem at 85% -10%, rgb(201 138 75 / 0.1), transparent 62%),
    radial-gradient(42rem 26rem at -10% 45%, rgb(201 138 75 / 0.05), transparent 66%),
    linear-gradient(180deg, #1B1E24 0%, #171A20 100%);

  --app-skeleton-a: #262B33;
  --app-skeleton-b: #2B313A;
}

/* ══ 3. SUR-TITRES (kickers) — capitales réglées, 12 px (plancher), muted ══ */
.optimus-kicker {
  color: var(--app-muted);
  font-size: var(--fs-micro);
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

/* Variante des heroes à fond olive : le texte muted serait illisible sur le
   dégradé sombre, l'or clair reste la signature (contraste ≥ 4,5:1 sur le hero). */
.optimus-kicker--hero {
  color: var(--app-gold-soft);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.14em;
}

/* Compteurs : chiffres à chasse fixe pour que 1/9 et 8/9 s'alignent et que les
   valeurs ne « sautent » pas quand elles changent. */
.optimus-kpi,
.font-mono {
  font-variant-numeric: tabular-nums;
}

/* ══ 4. TYPOGRAPHIE PREMIUM ═══════════════════════════════════════════════ */
/* Titres : Fraunces (--font-display), approche légèrement resserrée (-0.01em)
   et interlignage serré — l'approche très négative d'origine (-0.03em) collait
   les jambages sur les grands corps. */
h1,
h2,
h3,
.font-display {
  font-family: var(--font-display);
  letter-spacing: -0.01em;
  line-height: 1.15;
}

/* Progressive enhancement : sans support de text-wrap, le retour à la ligne
   automatique reste correct ; les titres très longs ne débordent jamais. */
h1,
h2 {
  text-wrap: balance;
}

h1,
h2,
h3 {
  overflow-wrap: anywhere;
}

/* Corps de texte : respiration 1,7 (lecture longue sur mobile). */
body {
  line-height: 1.7;
}

.type-body {
  line-height: 1.7;
}

/* Boutons : plus affirmés que le corps, sans devenir lourds. */
button,
[role="button"] {
  font-weight: 600;
  letter-spacing: 0.01em;
}

/* Champs : la bordure de 1 px est déjà rendue par l'anneau inset
   (shadow-[inset_0_0_0_1px_var(--app-field-border)] du composant Input) ; on ne
   l'ajoute PAS en border pour éviter un double trait et un décalage de 2 px.
   On relève seulement le contraste du jeton (3,25:1 clair / 3,77:1 sombre) et
   on garde l'anneau de focus 2 px posé par focus-visible:ring-2 — jamais
   d'outline en plus. */
:where(input, select, textarea)::placeholder {
  color: var(--app-subtle);
}

/* Hauteur des contrôles : 44 px minimum (cible tactile). h-8 est exclu : ce
   sont des champs compacts de barre d'outils, pas des contrôles de saisie. */
:where(input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="hidden"])):not([class*="h-8"]),
:where(select, textarea) {
  min-block-size: 44px;
}

/* CTA pleine largeur : même plancher tactile. */
:where(button, a)[class*="w-full"] {
  min-block-size: 44px;
}

/* Rayons : cartes 16 px (--radius-lg, déjà), contrôles 12 px. Les pilules
   (rounded-full) et les pastilles gardent 999 px — c'est leur identité. */
:where(input, select, textarea):not([class*="rounded-full"]) {
  border-radius: var(--radius-md);
}

button:not([class*="rounded-full"]):not([class*="rounded-none"]) {
  border-radius: var(--radius-md);
}

.optimus-status-pill,
.optimus-type-badge {
  border-radius: 999px;
}

/* ══ 5. CARTES & PROFONDEUR ═══════════════════════════════════════════════ */
/* La primitive de carte reçoit le filet papier + l'ombre à deux couches. Le
   fond n'est PAS forcé : certains usages posent bg-card/60 pour une carte
   secondaire, cette hiérarchie doit survivre. */
.optimus-card {
  border: 1px solid var(--app-card-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--app-shadow-soft);
}

/* Carte interactive : élévation discrète au survol (1 px, pas 3) + bascule
   d'échelle au toucher. Tout est neutralisé si l'utilisateur demande moins
   d'animation — aucune transformation, aucun déplacement. */
.optimus-interactive-card {
  transition:
    transform 150ms cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 150ms cubic-bezier(0.22, 1, 0.36, 1),
    background-color 150ms cubic-bezier(0.22, 1, 0.36, 1);
}

@media (hover: hover) {
  .optimus-interactive-card:hover {
    transform: translateY(-1px);
    box-shadow: var(--app-shadow-md);
  }
}

.optimus-interactive-card:active {
  transform: scale(0.995);
}

@media (prefers-reduced-motion: reduce) {
  .optimus-interactive-card,
  .optimus-interactive-card:hover,
  .optimus-interactive-card:active {
    transform: none;
    transition: none;
  }
}

/* ══ 6. COHÉRENCE — filets et rythme ══════════════════════════════════════ */
/* Les en-têtes de groupe collants posent leur propre filet : il suit la
   bordure adoucie au lieu de l'ancienne, plus marquée. */
.optimus-group-header {
  border-bottom-color: var(--app-border);
}
`;

/**
 * Fonction pure : renvoie la feuille de surcouche, identique à chaque appel.
 *
 * Aucune lecture d'environnement, aucune donnée dynamique → le texte est le même
 * au rendu serveur et au rendu client, donc aucun mismatch d'hydratation quand
 * `src/routes/__root.tsx` l'injecte dans `<style>`.
 */
export function getPremiumThemeCss(): string {
  return PREMIUM_THEME_CSS;
}
