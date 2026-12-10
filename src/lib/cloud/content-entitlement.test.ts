import assert from "node:assert/strict";
import test from "node:test";

import {
  CONTENT_ENTITLEMENT_ID,
  describeContentToken,
  planContentEntitlement,
} from "./content-entitlement.ts";

/* ============================================================================
   Droit local dérivé du jeton de contenu — module PUR.

   QA L5-2 : le pont ne doit plus poser un `OPTIMUS_PRO` permanent. Ces tests
   fixent les trois règles : échéance = celle du jeton, jamais « pro » pour un
   jeton d'essai, retrait quand le jeton est expiré/illisible.
   ============================================================================ */

const NOW = new Date("2026-12-10T12:00:00Z").getTime();
const IN_1_HOUR = NOW + 3_600_000;
const YESTERDAY = NOW - 86_400_000;

/** Jeton volontairement illisible : aucune structure JWT exploitable. */
const UNREADABLE = "pas-un-jwt";

function b64url(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

/** Jeton factice : la signature n'est jamais vérifiée côté client. */
function token(payload: Record<string, unknown>): string {
  return `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url(payload)}.signature`;
}

test("le droit hérite de l'expiration RÉELLE du jeton (jamais null)", () => {
  const plan = planContentEntitlement({
    token: token({ licenseId: "lic-42", tier: "premium", exp: Math.floor(IN_1_HOUR / 1000) }),
    now: NOW,
  });
  assert.deepEqual(plan, { action: "grant", expiresAt: IN_1_HOUR });
});

test("un jeton d'essai ne pose JAMAIS de droit OPTIMUS_PRO", () => {
  const plan = planContentEntitlement({
    token: token({ licenseId: "trial", tier: "premium", exp: Math.floor(IN_1_HOUR / 1000) }),
    now: NOW,
  });
  assert.deepEqual(plan, { action: "clear", reason: "trial" });
});

test("un jeton expiré retire le droit (pas de grace period locale)", () => {
  const plan = planContentEntitlement({
    token: token({ licenseId: "lic-42", tier: "premium", exp: Math.floor(YESTERDAY / 1000) }),
    now: NOW,
  });
  assert.deepEqual(plan, { action: "clear", reason: "expired" });
});

test("sans jeton, le droit est retiré", () => {
  assert.deepEqual(planContentEntitlement({ token: null, now: NOW }), {
    action: "clear",
    reason: "no-token",
  });
});

test("un jeton illisible ou sans exp ne promeut personne", () => {
  assert.deepEqual(planContentEntitlement({ token: UNREADABLE, now: NOW }), {
    action: "clear",
    reason: "unreadable",
  });
  assert.deepEqual(
    planContentEntitlement({ token: token({ licenseId: "lic-42" }), now: NOW }),
    { action: "clear", reason: "unreadable" },
  );
});

test("describeContentToken lit exp et le marqueur d'essai, sans lever", () => {
  assert.deepEqual(
    describeContentToken(token({ licenseId: "trial", exp: Math.floor(IN_1_HOUR / 1000) })),
    { expiresAt: IN_1_HOUR, trial: true },
  );
  assert.equal(describeContentToken(""), null);
  assert.equal(describeContentToken("a.b"), null);
});

test("l'identifiant du droit dérivé est stable (retrait ciblé)", () => {
  assert.equal(CONTENT_ENTITLEMENT_ID, "ent-content-session");
});
