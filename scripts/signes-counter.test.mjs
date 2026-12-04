/**
 * Garde-fou — compteur de progression de /signes.
 *
 * BUG RÉEL (2026-10-18) : la page affichait « 1 / 10 » alors que le catalogue
 * contenait 110 fiches. Ce n'était PAS un total codé en dur (vérifié : le
 * composant affichait déjà `items.length`) — c'était un bundle périmé resservi
 * par le service worker (voir public/sw.js et les règles de cache).
 *
 * Ce test verrouille la propriété qui doit rester vraie quoi qu'il arrive :
 *
 *   1. le total affiché est DÉRIVÉ du catalogue chargé (`items.length`), jamais
 *      d'une constante — sinon le compteur mentirait dès le prochain lot de
 *      contenu (10 → 90 → 110 aujourd'hui) ;
 *   2. « Suivant » n'est borné que par `items.length - 1` : aucune limite en
 *      dur ne doit empêcher d'atteindre la 110e fiche ;
 *   3. le chargeur ne tronque pas le catalogue (aucun `slice`/`limit`) ;
 *   4. le manifeste publié et les fiches sur disque sont d'accord sur le
 *      total — un catalogue à moitié présent afficherait un total faux.
 *
 * Le test est volontairement indifférent à l'emplacement des fiches
 * (`public/content/signes/` avant S1, `private/content/signes/` après) pour
 * rester vert pendant la transition.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ROUTE = join(ROOT, "src/routes/signes.tsx");
const CATALOG = join(ROOT, "src/lib/signes/catalog.ts");
const MANIFEST = join(ROOT, "public/content/signes/_index.json");
const SHEET_DIRS = ["public/content/signes", "private/content/signes"];

const route = readFileSync(ROUTE, "utf8");
const catalog = readFileSync(CATALOG, "utf8");

/**
 * Badge de compteur découpé en deux : l'attribut `data-signes-count` et le TEXTE
 * affiché. ⚠️ On ne teste pas la balise entière — son `className` contient des
 * chiffres (`px-2 py-1`), ce qui faisait échouer une assertion « aucun chiffre »
 * pour une raison sans rapport avec le compteur.
 */
test("le total affiché vient du catalogue chargé, jamais d'une constante", () => {
  // Depuis le « livre » (2026-12), le total est affiché dans l'en-tête et
  // transmis à la fiche. L'ancien badge `data-signes-count` a disparu au profit
  // d'une navigation par chapitres : on garde l'invariant, pas la balise.
  assert.match(
    route,
    /\{items\.length\}\s*fiches/,
    "le nombre de fiches affiché doit être dérivé de `items.length`",
  );
  assert.match(
    route,
    /total=\{items\.length\}/,
    "le total transmis à la fiche doit venir du catalogue",
  );
});

test("« Suivant » n'est borné que par la longueur du catalogue", () => {
  // Navigation du livre : l'index de la fiche est calculé par `ficheNumber`,
  // et la suivante n'existe que si l'on n'est pas à la dernière.
  assert.match(
    route,
    /ficheNumber\(items, fiche\.id\) < items\.length/,
    "la fiche suivante doit être bornée par `items.length`",
  );
  assert.match(route, /nextFiche/, "la navigation doit passer par `nextFiche`");
  assert.doesNotMatch(route, /\b(MAX_ITEMS|TOTAL_ITEMS|PAGE_SIZE|LIMIT)\b/);
});

test("le chargeur ne tronque pas le catalogue", () => {
  // Un `slice(0, N)` ou un `limit` sur les items réintroduirait le bug côté données.
  assert.doesNotMatch(
    catalog,
    /\.slice\(\s*0\s*,\s*\d+\s*\)/,
    "catalog.ts tronque la liste des fiches (slice(0, N))",
  );
  assert.doesNotMatch(catalog, /\blimit\b/i, "catalog.ts applique une limite au catalogue");

  // Depuis S1 (e ´fb5824), le chemin nominal est UNE requête qui renvoie le
  // catalogue complet : `_catalog.json`. L'invariant « aucun sous-ensemble »
  // s'exprime donc ainsi : la réponse est mise en cache et renvoyée TELLE QUELLE
  // (pas de `filter`, pas de `slice`, pas de `sort` sur les items).
  assert.match(
    catalog,
    /catalogCache = raw;\s*\n\s*return \{ status: "ok", data: raw \};/,
    "catalog.ts doit renvoyer le catalogue complet reçu (aucun sous-ensemble)",
  );

  // Repli (déploiement sans endpoint groupé) : TOUS les ids de TOUTES les
  // catégories du manifeste sont parcourus — `Object.values(...).flat()`.
  assert.match(
    catalog,
    /Object\.values\(index\.categories\)\.flat\(\)/,
    "le repli doit concaténer toutes les catégories du manifeste (flat)",
  );
  assert.match(
    catalog,
    /for \(const id of ids\)/,
    "chaque id du manifeste doit être demandé (pas un sous-ensemble)",
  );
  assert.match(
    catalog,
    /items\.push\(raw\)/,
    "les fiches valides sont ajoutées (filtrage par validation, pas troncature)",
  );
});

test("le manifeste publié et les fiches sur disque sont d'accord sur le total", () => {
  const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
  const categories = manifest.categories ?? {};
  const ids = Object.values(categories).flat();

  assert.ok(ids.length >= 100, `le manifeste ne déclare que ${ids.length} fiches (< 100)`);
  assert.equal(new Set(ids).size, ids.length, "ids dupliqués dans le manifeste");

  const missing = ids.filter(
    (id) => !SHEET_DIRS.some((dir) => existsSync(join(ROOT, dir, `${id}.json`))),
  );
  assert.deepEqual(missing, [], `fiches déclarées mais absentes du disque : ${missing.join(", ")}`);

  // Le total affiché par la page est celui du manifeste : on peut donc l'ancrer.
  const expected = 110;
  assert.equal(
    ids.length,
    expected,
    `le total servi est ${ids.length} ; la QA et la doc attendent ${expected}. ` +
      "Mettre à jour ce test ET docs/DECISIONS.md si le catalogue change.",
  );
});
