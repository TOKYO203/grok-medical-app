import assert from "node:assert/strict";
import test from "node:test";
import {
  DEV_USER_ID,
  IdentityUnavailableError,
  UnauthorizedError,
  resolveDevFallbackUserId,
} from "./authorization-errors.ts";

/**
 * D7 — le chemin « auth désactivée + DATABASE_URL présente » doit lever
 * l'erreur d'autorisation TYPÉE (401), pas une `Error` générique : un loader SSR
 * affichait sinon un échec opaque au lieu de « reconnectez-vous ». Le fail-closed
 * est conservé et la cause reste journalisée côté serveur.
 */

test("auth désactivée + base réelle ⇒ UnauthorizedError 401, cause journalisée", () => {
  const logs: string[] = [];
  let caught: unknown;
  try {
    resolveDevFallbackUserId(true, (message) => logs.push(message));
  } catch (error) {
    caught = error;
  }

  assert.ok(caught instanceof UnauthorizedError, "l'erreur doit être typée UnauthorizedError");
  assert.equal((caught as UnauthorizedError).status, 401);
  assert.equal((caught as UnauthorizedError).name, "UnauthorizedError");
  assert.equal(logs.length, 1, "la cause doit être journalisée exactement une fois");
  assert.match(logs[0], /DATABASE_URL/);
});

test("sans base réelle, l'utilisateur de dev historique reste autorisé", () => {
  assert.equal(resolveDevFallbackUserId(false, () => {}), DEV_USER_ID);
});

test("IdentityUnavailableError reste une indisponibilité 503 (contrat inchangé)", () => {
  const error = new IdentityUnavailableError();
  assert.equal(error.status, 503);
  assert.equal(error.name, "IdentityUnavailableError");
});
