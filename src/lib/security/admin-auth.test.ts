import assert from "node:assert/strict";
import test from "node:test";
import {
  adminSecretMatches,
  readAdminSessionToken,
  requireAdminKey,
  signAdminSessionToken,
  verifyAdminSessionToken,
} from "./admin-auth.server.ts";

/**
 * Le correctif localStorage repose sur une seule hypothèse : le jeton HMAC
 * signé par le serveur est accepté par `requireAdminKey` alors que le mot de
 * passe brut n'est plus la preuve stockée côté navigateur. Ces tests couvrent
 * les deux preuves ainsi que les falsifications évidentes du jeton.
 *
 * Le throttle de `requireAdminKey` est volontairement traversé : les appels de
 * ce fichier restent très en dessous du budget (60/min) et le test vérifie
 * aussi que le refus intervient APRÈS le throttle, sans fuite de la valeur.
 */

const ADMIN_PROOF = "test-admin-proof-0123456789";
const OTHER_ADMIN_PROOF = "test-admin-proof-alternate-9876543210";
const DAY_MS = 24 * 60 * 60 * 1000;

function usePassword(value: string | undefined) {
  if (value === undefined) Reflect.deleteProperty(process.env, "ADMIN_PASSWORD");
  else Reflect.set(process.env, "ADMIN_PASSWORD", value);
}

/** Altère un caractère du MAC sans casser le décodage base64url. */
function tamper(token: string): string {
  const [actor, issuedAt, mac] = token.split(".");
  const head = mac[0] === "A" ? "B" : "A";
  return `${actor}.${issuedAt}.${head}${mac.slice(1)}`;
}

test("un jeton signé par le serveur est accepté et un jeton falsifié refusé", () => {
  usePassword(ADMIN_PROOF);
  const token = signAdminSessionToken();
  assert.equal(typeof token, "string");
  assert.equal(verifyAdminSessionToken(token), true);
  assert.equal(verifyAdminSessionToken(tamper(token!)), false);
  usePassword(undefined);
});

test("le jeton porte l'email opérateur et le rend lisible au serveur", () => {
  usePassword(ADMIN_PROOF);
  const token = signAdminSessionToken(Date.now(), "Operateur@Example.com");
  assert.equal(typeof token, "string");
  assert.equal(readAdminSessionToken(token!)?.actor, "operateur@example.com");
  // Un acteur vidé ne peut pas être signé.
  assert.equal(signAdminSessionToken(Date.now(), "   "), null);
  usePassword(undefined);
});

test("un jeton de l'ancien format sans acteur est refusé", () => {
  usePassword(ADMIN_PROOF);
  // Ancien format v1 : <issuedAt>.<mac>. Il n'a pas d'acteur et ne doit plus
  // ouvrir le back-office, sinon les actions resteraient non attribuables.
  assert.equal(verifyAdminSessionToken("1700000000.abcdef"), false);
  usePassword(undefined);
});

test("un jeton expiré (au-delà du TTL de 7 jours) est refusé", () => {
  usePassword(ADMIN_PROOF);
  const stale = signAdminSessionToken(Date.now() - 8 * DAY_MS);
  assert.equal(typeof stale, "string");
  assert.equal(verifyAdminSessionToken(stale), false);
  usePassword(undefined);
});

test("un jeton signé avec un autre secret est refusé", () => {
  usePassword(ADMIN_PROOF);
  const token = signAdminSessionToken();
  usePassword(OTHER_ADMIN_PROOF);
  assert.equal(verifyAdminSessionToken(token), false);
  usePassword(undefined);
});

test("sans ADMIN_PASSWORD, aucune session n'est signée (fail closed)", () => {
  usePassword(undefined);
  assert.equal(signAdminSessionToken(), null);
  assert.equal(verifyAdminSessionToken("1700000000.abc"), false);
});

test("le mot de passe brut reste une preuve de secours valide", () => {
  usePassword(ADMIN_PROOF);
  assert.equal(adminSecretMatches(ADMIN_PROOF), true);
  assert.equal(adminSecretMatches(OTHER_ADMIN_PROOF), false);
  usePassword(undefined);
});

test("requireAdminKey accepte le jeton de session et le mot de passe brut, refuse le reste", async () => {
  usePassword(ADMIN_PROOF);
  const token = signAdminSessionToken();
  assert.equal(typeof token, "string");

  // Chemin normal : le jeton stocké dans le localStorage.
  const proof = await requireAdminKey(token!, "test-admin-session");
  assert.equal(proof.actor, "admin");
  // Secours CLI/scripts : le mot de passe brut.
  const fallback = await requireAdminKey(ADMIN_PROOF, "test-admin-session");
  assert.equal(fallback.actor, "admin-password");
  // Toute autre valeur est refusée avec le message inchangé.
  await assert.rejects(
    () => requireAdminKey(tamper(token!), "test-admin-session"),
    /Forbidden: admin key invalid/,
  );

  usePassword(undefined);
});
