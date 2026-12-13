import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_EXPLORE_GROUP,
  EXPLORE_GROUPS,
  NAV,
  exploreGroup,
  exploreGroupForPath,
  isActive,
} from "./navigation.ts";

/**
 * Garde-fou de l'AXE 1 (rangement de la navigation secondaire).
 *
 * L'accordéon desktop et les onglets segmentés du tiroir mobile ne sont que des
 * VUES de cette taxonomie : ce test verrouille le contrat qu'ils supposent —
 * 5 onglets primaires intacts, 4 groupes identifiés et ordonnés, aucune
 * destination en double, et un groupe retrouvé par chemin pour ouvrir la bonne
 * section à l'arrivée sur une page secondaire.
 */

test("les 5 onglets primaires restent inchangés, dans l'ordre", () => {
  assert.deepEqual(
    NAV.map((entry) => entry.to),
    ["/", "/demarche", "/cas", "/nosographie", "/profil"],
  );
});

test("les 4 groupes secondaires gardent identifiants et ordre, « Apprendre » par défaut", () => {
  assert.deepEqual(
    EXPLORE_GROUPS.map((group) => group.id),
    ["learn", "train", "tools", "community"],
  );
  assert.equal(DEFAULT_EXPLORE_GROUP, "learn");
  for (const group of EXPLORE_GROUPS) {
    assert.ok(group.items.length > 0, `groupe vide : ${group.id}`);
  }
});

test("aucune destination n'est proposée deux fois", () => {
  const all = [...NAV.map((entry) => entry.to), ...EXPLORE_GROUPS.flatMap((group) => group.items.map((item) => item.to))];
  assert.equal(new Set(all).size, all.length, "destination en double dans la navigation");
  // 5 onglets primaires + 15 destinations secondaires = 20 destinations.
  assert.equal(all.length, 20);
});

test("chaque page secondaire trouve son groupe, les onglets primaires n'en ont pas", () => {
  assert.equal(exploreGroupForPath("/bibliotheque"), "learn");
  assert.equal(exploreGroupForPath("/parcours/cardio-sca"), "learn");
  assert.equal(exploreGroupForPath("/ecg"), "train");
  assert.equal(exploreGroupForPath("/examen"), "train");
  assert.equal(exploreGroupForPath("/calculateurs"), "tools");
  assert.equal(exploreGroupForPath("/classement"), "community");
  for (const entry of NAV) {
    assert.equal(exploreGroupForPath(entry.to), undefined, `onglet primaire classé : ${entry.to}`);
  }
});

test("exploreGroup retrouve un groupe par identifiant", () => {
  assert.equal(exploreGroup("tools")?.labelKey, "nav.group.tools");
  assert.equal(exploreGroup("community")?.labelKey, "nav.group.community");
});

test("isActive : exact pour la racine, préfixé pour les pages enfants", () => {
  assert.equal(isActive("/", "/"), true);
  assert.equal(isActive("/cas", "/"), false);
  assert.equal(isActive("/cas/abc", "/cas"), true);
  assert.equal(isActive("/examen-clinique", "/examen"), false);
});
