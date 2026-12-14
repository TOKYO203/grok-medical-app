import assert from "node:assert/strict";
import test from "node:test";

import {
  resolveSubscriptionAvailability,
  subscriptionAvailabilityBadge,
} from "./availability.ts";

/**
 * Défaut du 2026-12-13 : /tarifs affichait « Paiement ouvert » et
 * `data-tarifs-subscription-state="available"` en dur, sans lire la
 * configuration Mobile Money du serveur. Ces tests verrouillent la décision :
 * un canal non configuré ne peut plus être annoncé payable.
 */

test("Mobile Money configuré : l'abonnement est disponible, avec ou sans carte", () => {
  assert.equal(
    resolveSubscriptionAvailability({ mobileMoneyConfigured: true, cardConfigured: false }),
    "available",
  );
  assert.equal(
    resolveSubscriptionAvailability({ mobileMoneyConfigured: true, cardConfigured: true }),
    "available",
  );
});

test("carte seule : état card-only, le badge nomme la carte et pas Mobile Money", () => {
  const state = resolveSubscriptionAvailability({
    mobileMoneyConfigured: false,
    cardConfigured: true,
  });
  assert.equal(state, "card-only");

  const badge = subscriptionAvailabilityBadge(state);
  assert.match(badge.label, /carte/i);
  assert.doesNotMatch(badge.label, /mobile money/i);
  assert.equal(badge.tone, "accent");
});

test("aucun canal configuré : état unavailable, jamais « Paiement ouvert »", () => {
  const state = resolveSubscriptionAvailability({
    mobileMoneyConfigured: false,
    cardConfigured: false,
  });
  assert.equal(state, "unavailable");

  const badge = subscriptionAvailabilityBadge(state);
  assert.notEqual(badge.label, "Paiement ouvert");
  assert.doesNotMatch(badge.label, /ouvert/i);
  assert.equal(badge.tone, "neutral");
});

test("configuration indéterminée (repli du loader) : pas de promesse de paiement", () => {
  // Le loader renvoie exactement ce repli quand la lecture serveur échoue :
  // on ne peut pas confirmer un canal, donc on n'annonce rien de payable.
  const state = resolveSubscriptionAvailability({
    mobileMoneyConfigured: false,
    cardConfigured: false,
  });
  assert.notEqual(subscriptionAvailabilityBadge(state).label, "Paiement ouvert");
});

test("seul l'état available porte le libellé « Paiement ouvert »", () => {
  const labels = (["available", "card-only", "unavailable"] as const).map(
    (state) => subscriptionAvailabilityBadge(state).label,
  );
  assert.deepEqual(
    labels.filter((label) => label === "Paiement ouvert"),
    ["Paiement ouvert"],
  );
});
