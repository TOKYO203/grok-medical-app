/**
 * Rail de détail de la carte mentale — modèle PUR, exécutable sous
 * `node --experimental-strip-types` SANS résolveur d'alias ni hook.
 *
 * POURQUOI CE MODULE
 * Le canevas est un espace contraint : il ne peut montrer que le libellé d'un
 * nœud et ses trois premières feuilles (cf. `leafPreviewLines`). Tout le reste —
 * le `detail` éditorial du nœud, CHAQUE feuille avec SON detail, la liste des
 * sous-branches — n'existe nulle part à l'écran dans l'ancienne version : le
 * panneau sous la carte n'affichait que des libellés nus, et ignorait
 * `leaf.detail` alors que les JSON en fournissent.
 *
 * ⚠️ AUCUN IMPORT DE VALEUR, AUCUN IMPORT RELATIF — contrainte de testabilité :
 * les gardes historiques installent `registerHooks` pour résoudre `@/…` et les
 * imports relatifs sans extension ; ce module s'en passe, donc son test unitaire
 * peut l'importer directement (`node --test fichier.test.ts`). Conséquence : la
 * table ton → criticité n'est PAS dupliquée ici, elle est INJECTÉE par la vue
 * (source unique : `@/lib/demarche/criticity`).
 */
import type { Mindmap } from "@/core/demarche";
import type { Criticity } from "@/lib/demarche/criticity";

/** Ré-export de types (effacés à la compilation) : le test n'importe QUE ce module. */
export type { Mindmap, Criticity };

export type MapDetailKind = "root" | "branch" | "child";

/** Une feuille telle qu'elle doit être LUE : son libellé ET son détail complet. */
export type MapDetailLeaf = { id: string; label: string; detail?: string };

/** Une sous-branche cliquable, avec de quoi l'annoncer (nombre de feuilles). */
export type MapDetailChild = {
  id: string;
  label: string;
  kind: "branch" | "child";
  leafCount: number;
  detail?: string;
};

export type MapNodeDetail = {
  id: string;
  label: string;
  kind: MapDetailKind;
  criticity: Criticity;
  /** Texte éditorial COMPLET du nœud (jamais tronqué par le rendu). */
  detail?: string;
  leaves: MapDetailLeaf[];
  children: MapDetailChild[];
  expanded: boolean;
};

/**
 * Identifiants de branches dans l'ordre du contenu — l'ordre est STABLE (il
 * vient du JSON, jamais d'un parcours de `Set` ou d'un tri par locale).
 */
export function allBranchIds(map: Mindmap): string[] {
  return map.branches.map((branch) => branch.id);
}

function leafCountOf(node: { leaves?: { id: string }[] }): number {
  return node.leaves?.length ?? 0;
}

/**
 * Détail complet d'un nœud, résolu depuis le contenu (et non depuis la
 * disposition, qui ne contient pas les enfants d'une branche repliée).
 *
 * `collapsed` porte l'état de pliage de la vue : par défaut VIDE, donc tout est
 * déplié — le premier écran montre toutes les branches, sans lire `window` ni
 * dépendre du navigateur (rendu serveur identique au rendu client).
 *
 * `criticities` associe un `branch.id` à sa criticité, RÉSOLUE par l'appelant
 * (`toneCriticity`, seule implémentation du mapping). Une branche absente de la
 * table retombe sur « bénin », comme un `tone` non renseigné dans le contenu.
 */
export function buildNodeDetail(
  map: Mindmap,
  nodeId: string,
  collapsed: ReadonlySet<string> = new Set<string>(),
  criticities: ReadonlyMap<string, Criticity> = new Map<string, Criticity>(),
): MapNodeDetail | null {
  const criticityOf = (branchId: string): Criticity => criticities.get(branchId) ?? "benin";

  if (nodeId === map.root.id) {
    return {
      id: map.root.id,
      label: map.root.label,
      kind: "root",
      criticity: "benin",
      detail: map.root.detail,
      leaves: [],
      children: map.branches.map((branch) => ({
        id: branch.id,
        label: branch.label,
        kind: "branch",
        leafCount: branch.children.reduce((count, child) => count + leafCountOf(child), 0),
      })),
      expanded: true,
    };
  }

  for (const branch of map.branches) {
    if (branch.id === nodeId) {
      return {
        id: branch.id,
        label: branch.label,
        kind: "branch",
        criticity: criticityOf(branch.id),
        detail: branch.detail,
        leaves: [],
        children: branch.children.map((child) => ({
          id: child.id,
          label: child.label,
          kind: "child",
          leafCount: leafCountOf(child),
          detail: child.detail,
        })),
        expanded: !collapsed.has(branch.id),
      };
    }

    for (const child of branch.children) {
      if (child.id !== nodeId) continue;
      return {
        id: child.id,
        label: child.label,
        kind: "child",
        // Un enfant n'a pas de ton propre : il hérite de la criticité RÉSOLUE de
        // sa branche — exactement comme sur le canevas (même couleur, même sens).
        criticity: criticityOf(branch.id),
        detail: child.detail,
        // TOUTES les feuilles, dans l'ordre du contenu, détails compris.
        leaves: (child.leaves ?? []).map((leaf) => ({
          id: leaf.id,
          label: leaf.label,
          detail: leaf.detail,
        })),
        children: [],
        expanded: false,
      };
    }
  }

  return null;
}
