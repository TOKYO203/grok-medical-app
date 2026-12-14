import assert from "node:assert/strict";
import test from "node:test";

import {
  CHECKOUT_INTERNAL_FAILURE,
  checkoutUnavailableResponse,
  guardCheckoutHandler,
} from "./guard.ts";

/**
 * Défaut du 2026-12-13 : `rateLimitRequest` était appelé hors `try/catch` dans
 * `/api/checkout/lemonsqueezy`. En production sans `RATE_LIMIT_SALT`, il lève et
 * le client recevait une page d'erreur HTML au lieu d'un JSON lisible.
 *
 * Ces tests simulent exactement cette panne : une fonction qui lève. Sans la
 * garde, l'exception remonterait et aucun 503 JSON ne serait produit.
 */

test("une exception du handler devient un 503 JSON stable", async () => {
  const logged: string[] = [];
  const response = await guardCheckoutHandler(
    async () => {
      throw new Error("RATE_LIMIT_SALT must be configured in production");
    },
    (message) => logged.push(message),
  );

  assert.equal(response.status, 503);
  assert.equal(response.headers.get("content-type"), "application/json");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), {
    error: "checkout_unavailable",
    reason: "internal",
  });
  // La panne est journalisée côté serveur, pas exposée au client.
  assert.equal(logged.length, 1);
});

test("le détail de l'exception ne fuit jamais dans la réponse", async () => {
  const response = await guardCheckoutHandler(async () => {
    throw new Error("postgresql://user:motdepasse@db.interne:5432/prod");
  });

  const raw = await response.text();
  assert.doesNotMatch(raw, /postgres|motdepasse|RATE_LIMIT_SALT/i);
  assert.equal(raw, JSON.stringify(CHECKOUT_INTERNAL_FAILURE));
});

test("une réponse normale traverse la garde inchangée", async () => {
  const original = new Response(JSON.stringify({ reference: "CMD-SUB-1-ABCDEF01" }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
  const response = await guardCheckoutHandler(async () => original);

  assert.equal(response, original);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { reference: "CMD-SUB-1-ABCDEF01" });
});

test("la réponse d'indisponibilité est identique à celle de la garde", async () => {
  const direct = checkoutUnavailableResponse();
  assert.equal(direct.status, 503);
  assert.deepEqual(await direct.json(), CHECKOUT_INTERNAL_FAILURE);
});
