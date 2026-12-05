import assert from "node:assert/strict";
import test from "node:test";

import {
  isGuestLearningPath,
  isPublicPath,
  normalizePathname,
  resolveCloudGate,
} from "./gate.ts";

/**
 * Politique de surface publique du gate.
 *
 * `/admin-login` est l'écran de connexion du back-office : il doit s'afficher
 * sans session, exactement comme `/login`. `/paiement-retour` est la cible de
 * redirection du prestataire de paiement : un acheteur qui revient de son
 * paiement n'a pas encore de session, et le verrouiller perdrait la commande.
 * `/admin-achats`, lui, reste protégé.
 */

test("les écrans de connexion et de retour paiement sont publics", () => {
  assert.equal(normalizePathname("/admin-login?x=1"), "/admin-login");
  assert.equal(isPublicPath("/admin-login"), true);
  assert.equal(isPublicPath("/admin-login?x=1"), true);
  assert.equal(isPublicPath("/paiement-retour"), true);
});

test("le back-office des achats reste protégé", () => {
  assert.equal(isPublicPath("/admin-achats"), false);
});

test("les pages marketing et tarifs restent publiques", () => {
  assert.equal(isPublicPath("/tarifs"), true);
});

test("le mode invité ouvre l'apprentissage sans ouvrir l'administration ni les achats", () => {
  assert.equal(isGuestLearningPath("/parcours"), true);
  assert.equal(isGuestLearningPath("/learn/cardio-sca-l2"), true);
  assert.equal(isGuestLearningPath("/bibliotheque"), true);
  assert.equal(isGuestLearningPath("/achats"), false);
  assert.equal(isGuestLearningPath("/admin-achats"), false);
  assert.equal(
    resolveCloudGate({ configured: true, status: "anonymous", pathname: "/parcours" }),
    "public",
  );
  assert.equal(
    resolveCloudGate({ configured: true, status: "anonymous", pathname: "/achats" }),
    "locked",
  );
});
