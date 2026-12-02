import assert from "node:assert/strict";
import test from "node:test";
import { allBranchIds, buildNodeDetail } from "./mindmap-detail.ts";
import type { Criticity, Mindmap } from "./mindmap-detail.ts";

/**
 * Contrats du RAIL DE DÉTAIL de la carte mentale.
 *
 * ⚠️ Ce fichier n'importe QUE `./mindmap-detail.ts` et n'installe AUCUN hook de
 * résolution : c'est la condition pour qu'il soit réellement exécutable par
 * `node --test` en dépliage de types (les gardes qui touchent à la géométrie ou
 * à l'export, eux, vivent dans `scripts/mindmap-layout.test.mjs` et
 * `scripts/mindmap-export.test.mjs`, avec leur `registerHooks`). Un test qui ne
 * peut pas tourner ne prouve rien : ce fichier s'interdit donc toute dépendance
 * runtime (alias `@/…`, import relatif sans extension).
 *
 * Couverture : le rail lit le CONTENU (pas la disposition, qui ignore les
 * enfants d'une branche repliée), rend le `detail` complet, TOUTES les feuilles
 * avec leur propre `detail`, et la liste cliquable des sous-branches.
 */

const MAP: Mindmap = {
  root: { id: "racine", label: "Douleur thoracique", detail: "Détail complet de la racine." },
  branches: [
    {
      id: "eliminer",
      label: "Éliminer une urgence",
      tone: "urgence",
      detail: "Branche urgence : ce qui tue en premier.",
      children: [
        {
          id: "elim-sca",
          label: "SCA",
          detail: "Enfant SCA : détail éditorial.",
          leaves: [
            {
              id: "l1",
              label: "Douleur thoracique constrictive irradiante",
              detail: "Détail de la première feuille.",
            },
            { id: "l2", label: "Sueurs", detail: "Détail de la deuxième feuille." },
            { id: "l3", label: "Nausees", detail: "Détail de la troisième feuille." },
            { id: "l4", label: "Dyspnee", detail: "Détail de la quatrième feuille." },
            { id: "l5", label: "Angoisse", detail: "Détail de la cinquième feuille." },
          ],
        },
      ],
    },
    {
      id: "bilan",
      label: "Bilan",
      tone: "reflexe",
      detail: "Branche bilan : examens utiles.",
      children: [],
    },
  ],
};

/** Table de criticité INJECTÉE, comme le fait la vue avec `toneCriticity`. */
const CRITICITIES: ReadonlyMap<string, Criticity> = new Map([
  ["eliminer", "critique"],
  ["bilan", "examens"],
]);

test("les branches sont listées dans l'ordre du contenu (aucun tri implicite)", () => {
  assert.deepEqual(allBranchIds(MAP), ["eliminer", "bilan"]);
});

test("la racine expose ses branches comme enfants cliquables, sans feuille propre", () => {
  const detail = buildNodeDetail(MAP, "racine", new Set(), CRITICITIES);
  assert.ok(detail);
  assert.equal(detail.kind, "root");
  assert.equal(detail.detail, "Détail complet de la racine.");
  assert.deepEqual(detail.leaves, []);
  assert.deepEqual(
    detail.children.map((child) => [child.id, child.kind, child.leafCount]),
    [
      ["eliminer", "branch", 5],
      ["bilan", "branch", 0],
    ],
  );
});

test("une branche porte sa criticité résolue, son detail et ses sous-branches", () => {
  const detail = buildNodeDetail(MAP, "eliminer", new Set(), CRITICITIES);
  assert.ok(detail);
  assert.equal(detail.kind, "branch");
  assert.equal(detail.criticity, "critique");
  assert.equal(detail.detail, "Branche urgence : ce qui tue en premier.");
  assert.deepEqual(
    detail.children.map((child) => [child.id, child.kind, child.leafCount, child.detail]),
    [["elim-sca", "child", 5, "Enfant SCA : détail éditorial."]],
  );
  // Tout est déplié par défaut : l'état plié est porté par `collapsed`.
  assert.equal(detail.expanded, true);
  assert.equal(
    buildNodeDetail(MAP, "eliminer", new Set(["eliminer"]), CRITICITIES)?.expanded,
    false,
  );
});

test("une feuille garde son libellé ET son detail, sans troncature ni perte", () => {
  const detail = buildNodeDetail(MAP, "elim-sca", new Set(), CRITICITIES);
  assert.ok(detail);
  assert.equal(detail.kind, "child");
  // Un enfant hérite de la criticité RÉSOLUE de sa branche (même couleur sur le
  // canevas) : le mapping n'est jamais dupliqué dans ce module.
  assert.equal(detail.criticity, "critique");
  assert.equal(detail.detail, "Enfant SCA : détail éditorial.");
  assert.deepEqual(detail.children, []);
  // TOUTES les feuilles, y compris au-delà des trois du canevas.
  assert.deepEqual(
    detail.leaves.map((leaf) => leaf.id),
    ["l1", "l2", "l3", "l4", "l5"],
  );
  assert.equal(detail.leaves[0]?.label, "Douleur thoracique constrictive irradiante");
  assert.equal(detail.leaves[4]?.detail, "Détail de la cinquième feuille.");
});

test("une branche sans criticité injectée retombe sur « bénin » (ton absent)", () => {
  const detail = buildNodeDetail(MAP, "eliminer");
  assert.ok(detail);
  assert.equal(detail.criticity, "benin");
  // Sans `collapsed` fourni, la branche est dépliée : aucun état caché.
  assert.equal(detail.expanded, true);
});

test("un identifiant inconnu ne fabrique pas de nœud fantôme", () => {
  assert.equal(buildNodeDetail(MAP, "inexistant", new Set(), CRITICITIES), null);
});
