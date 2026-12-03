/**
 * Feuille de style de la PAGE DE LECTURE d'une fiche (`/pathologie/$slug`).
 *
 * Deux contrats de mise en page que les utilitaires ne couvrent pas sans
 * dupliquer le DOM :
 *  1. sous 640 px, un tableau devient une pile de cartes « titre / valeurs » —
 *     le titre de carte est l'en-tête de ligne (`th[scope="row"]`), les valeurs
 *     portent leur libellé via `data-label`, donc AUCUNE cellule n'est perdue ;
 *  2. à l'impression, la navigation, les onglets et le sommaire disparaissent,
 *     les sections repliées sont forcées ouvertes et un encadré, un tableau ou
 *     une figure ne se coupe plus en deux pages.
 *
 * Les règles vivent avec le composant (patron déjà employé par
 * `mobile-tools-drawer.tsx`) plutôt que dans `styles.css` : elles ne concernent
 * que cette vue et n'existent dans le document que tant qu'elle est montée.
 * Les sélecteurs de tableau sont en plus ancrés sur `[data-fiche-table-stack]`,
 * donc la vue « compacte » de `/demarche/$id` n'est jamais touchée.
 */
export const FICHE_READING_CSS = `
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
    background: var(--app-secondary);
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
    font-size: 11px;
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
     TEXTE (--app-gold, AA sur --app-secondary), sans libellé ::before
     (il EST le libellé) ni fond de colonne. */
  [data-fiche-table-stack] th[scope="row"] {
    display: block;
    width: 100%;
    margin: 0 0 0.25rem;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--app-gold);
    font-size: 11px;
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

  * {
    box-shadow: none !important;
  }
}
`;
