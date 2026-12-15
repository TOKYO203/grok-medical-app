/**
 * Feuilles de style de la PAGE DE LECTURE d'une fiche (`/pathologie/$slug`).
 *
 * Trois contrats de mise en page que les utilitaires ne couvrent pas sans
 * dupliquer le DOM :
 *  1. le fond PAPIER de la colonne de lecture (teinte chaude, et surface
 *     profonde en thème sombre) ;
 *  2. sous 640 px, un tableau devient une pile de cartes « titre / valeurs » —
 *     le titre de carte est l'en-tête de ligne (`th[scope="row"]`), les valeurs
 *     portent leur libellé via `data-label`, donc AUCUNE cellule n'est perdue ;
 *  3. à l'impression, la navigation, les onglets et le sommaire disparaissent,
 *     les sections repliées sont forcées ouvertes et un encadré, un tableau ou
 *     une figure ne se coupe plus en deux pages.
 *
 * Les règles vivent avec le composant (patron déjà employé par
 * `mobile-tools-drawer.tsx`) plutôt que dans `styles.css` : elles ne concernent
 * que cette vue et n'existent dans le document que tant qu'elle est montée.
 * Les sélecteurs de tableau sont en plus ancrés sur `[data-fiche-table-stack]`,
 * donc la vue « compacte » de `/demarche/$id` n'est jamais touchée.
 */
/**
 * BANDEAU D'OUVERTURE de la fiche (`/pathologie/$slug`). Même patron de texture
 * que la couverture du livre des signes (`.signe-cover`, `styles.css`) : filets
 * réglés, filet doré en dos, dégradé d'accent → primaire. Aucune image bitmap.
 * Le voile sombre garantit le contraste du texte blanc : blanc sur le dégradé
 * voilé ≥ 4,5:1 dans les deux thèmes (mesure du pire coin, texte en grand).
 */
export const FICHE_OPENING_CSS = `
.fiche-opening {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  background:
    repeating-linear-gradient(
      0deg,
      rgb(255 255 255 / 0.055) 0 1px,
      transparent 1px 26px
    ),
    linear-gradient(180deg, rgb(0 0 0 / 0.24), rgb(0 0 0 / 0.38)),
    linear-gradient(118deg, var(--app-accent) 0%, var(--app-primary) 82%);
  color: #ffffff;
}

.fiche-opening::before {
  position: absolute;
  inset: 0 auto 0 0;
  width: 5px;
  background: linear-gradient(
    180deg,
    var(--app-gold-soft),
    color-mix(in oklab, var(--app-gold) 55%, transparent)
  );
  content: "";
  pointer-events: none;
}

@media print {
  .fiche-opening {
    background: #fff !important;
    color: #1d1b18 !important;
  }

  .fiche-opening::before {
    content: none;
  }
}
`;

export const FICHE_READING_CSS = `
/* LOT 9 — fond PAPIER de la lecture (au lieu du blanc des cartes).
   #FBF7EF : contraste vérifié — texte #1D1B18 → 16,3:1, texte muté (légendes)
   6,9:1, or de texte #7E5B12 → 5,9:1. En thème sombre on garde une surface
   profonde (le papier clair y serait illisible avec --app-fg clair). */
[data-fiche-reading-column] {
  background-color: #FBF7EF;
}

html[data-theme="dark"] [data-fiche-reading-column] {
  background-color: #191C20;
}

@media screen and (max-width: 639px) {
  [data-fiche-table-stack] table,
  [data-fiche-table-stack] tbody,
  [data-fiche-table-stack] tr,
  [data-fiche-table-stack] td,
  [data-fiche-table-stack] th[scope="row"] {
    display: block;
    width: 100%;
  }

  [data-fiche-table-stack] table {
    min-width: 0;
  }

  [data-fiche-table-stack] thead {
    display: none;
  }

  [data-fiche-table-stack] tbody {
    padding: 0.5rem;
  }

  [data-fiche-table-stack] tr {
    padding: 0.75rem 0.875rem;
    background: var(--app-card);
    border-radius: var(--radius-md);
  }

  [data-fiche-table-stack] tr + tr {
    margin-top: 0.5rem;
  }

  [data-fiche-table-stack] td {
    display: grid;
    grid-template-columns: minmax(0, 7.5rem) minmax(0, 1fr);
    gap: 0.5rem;
    padding: 0.125rem 0;
    border: 0;
  }

  [data-fiche-table-stack] td::before {
    content: attr(data-label);
    color: var(--app-subtle);
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.08em;
    line-height: 1.5;
    text-transform: uppercase;
  }

  [data-fiche-table-stack] td:not([data-label])::before,
  [data-fiche-table-stack] td[data-label=""]::before {
    content: "";
  }

  /* L'en-tête de ligne devient le TITRE de la carte : pleine largeur, or de
     TEXTE (--app-gold, AA sur --app-card dans les 8 combinaisons thème×palette),
     sans libellé ::before (il EST le libellé) ni fond de colonne. */
  [data-fiche-table-stack] th[scope="row"] {
    display: block;
    width: 100%;
    margin: 0 0 0.25rem;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--app-gold);
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.08em;
    line-height: 1.5;
    text-align: left;
    text-transform: uppercase;
  }

  [data-fiche-table-stack] th[scope="row"]::before {
    content: none;
  }
}

@media print {
  /* 1. Navigation, onglets et sommaire : aucun intérêt sur papier. */
  aside,
  [data-mobile-header],
  [data-mobile-navigation],
  [role="tablist"],
  [data-demarche-tabs],
  [data-fiche-toc] {
    display: none !important;
  }

  /* 2. Sections forcées ouvertes : sous 768 px l'accordéon masque le panneau,
     l'impression le rétablit pour ne rien perdre. */
  [data-fiche-section-panel] {
    display: block !important;
  }

  /* 3. Pas de colonne étroite, pas de défilement horizontal sur papier. */
  [data-fiche-reading-column] {
    max-width: none !important;
  }

  [data-fiche-table-stack] {
    overflow: visible !important;
  }

  [data-fiche-table-stack] table {
    display: table;
    width: 100%;
    min-width: 0;
  }

  [data-fiche-table-stack] thead {
    display: table-header-group;
  }

  [data-fiche-table-stack] tbody {
    display: table-row-group;
  }

  [data-fiche-table-stack] tr {
    display: table-row;
    margin: 0;
    padding: 0;
    background: transparent;
  }

  [data-fiche-table-stack] td,
  [data-fiche-table-stack] th[scope="row"] {
    display: table-cell;
    padding: 0.25rem 0.5rem;
  }

  [data-fiche-table-stack] td::before {
    content: none;
  }

  /* 4. Un encadré, un tableau ou une figure ne se coupe pas en deux pages. */
  [data-demarche-callout],
  [data-demarche-redflags],
  [data-demarche-local-adaptation],
  table,
  figure {
    break-inside: avoid;
  }

  h1,
  h2,
  h3 {
    break-after: avoid;
    break-inside: avoid;
  }

  /* 5. Fond blanc et ombres retirées : l'encre ne noircit pas la page. */
  body {
    background: #fff !important;
  }

  [data-fiche-reading-column] {
    background: #fff !important;
  }

  * {
    box-shadow: none !important;
  }
}
`;
