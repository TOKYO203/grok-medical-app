import assert from "node:assert/strict";
import test from "node:test";

import {
  describePaymentReturn,
  MISSING_PAYMENT_DATA,
  paymentReference,
  resolvePaymentChannel,
  resolvePaymentOutcome,
} from "./payment-return.ts";

/**
 * Défaut du 2026-12-13 : `/paiement-retour` parlait uniquement de Mobile Money.
 * Un client qui venait de payer par carte lisait « Ton paiement Mobile Money a
 * été reçu ». Ces tests verrouillent un texte par canal et par issue, et
 * interdisent de promettre une licence sur un échec.
 */

const PAYMENT_ID = "pay_1234567890";

test("carte : succès annonce la carte et une activation en quelques secondes", () => {
  const view = describePaymentReturn({
    status: "success",
    payment_id: PAYMENT_ID,
    provider: "lemonsqueezy",
  });

  assert.equal(view.channel, "card");
  assert.equal(view.outcome, "success");
  assert.match(view.message, /carte/i);
  assert.match(view.message, /activation/i);
  assert.match(view.detail, /quelques secondes/i);
  assert.doesNotMatch(view.message, /Mobile Money/i);
  assert.equal(view.reference, PAYMENT_ID);
  assert.equal(view.promisesLicence, true);
});

test("Mobile Money : le texte historique est conservé", () => {
  for (const provider of ["mobile-money", "MVola", "orange", undefined]) {
    const view = describePaymentReturn({
      status: "success",
      payment_id: "MOMO-42",
      provider,
    });
    assert.equal(view.channel, "mobile-money", `canal pour ${provider}`);
    assert.equal(view.message, "Ton paiement Mobile Money a été reçu. La licence est en cours de création.");
    assert.equal(view.title, "Paiement reçu 🎉");
    assert.equal(view.referenceLabel, "Référence Ariari");
  }
});

test("échec : message honnête, aucune promesse de licence", () => {
  for (const status of ["failed", "cancelled", "declined"]) {
    const view = describePaymentReturn({
      status,
      payment_id: PAYMENT_ID,
      provider: "card",
    });
    assert.equal(view.outcome, "failure");
    assert.equal(view.promisesLicence, false);
    assert.doesNotMatch(view.message, /en cours d'activation/i);
    assert.doesNotMatch(view.title, /reçu/i);
    assert.match(view.message, /n'a pas abouti/i);
    // Un échec ne doit jamais promettre une licence qui n'arrivera pas.
    assert.doesNotMatch(view.message, /licence (est |sera )?(en cours|créée|accordée)/i);
  }
});

test("paiement en cours : ni succès ni échec annoncés", () => {
  for (const status of [undefined, "", "pending", "processing", null]) {
    const view = describePaymentReturn({ status, provider: "card" });
    assert.equal(view.outcome, "pending");
    assert.equal(view.promisesLicence, false);
    assert.match(view.message, /confirmation/i);
    assert.equal(view.title, "Paiement en cours");
  }
});

test("une donnée de paiement absente s'affiche « — », jamais vide", () => {
  const view = describePaymentReturn({ status: "success", provider: "card" });
  assert.equal(view.reference, MISSING_PAYMENT_DATA);
  assert.equal(paymentReference("   "), MISSING_PAYMENT_DATA);
  assert.equal(paymentReference(null), MISSING_PAYMENT_DATA);
  assert.equal(paymentReference(PAYMENT_ID), PAYMENT_ID);
});

test("canal et issue se résolvent indépendamment du reste", () => {
  assert.equal(resolvePaymentChannel("CARD"), "card");
  assert.equal(resolvePaymentChannel("stripe"), "card");
  assert.equal(resolvePaymentChannel("mvola"), "mobile-money");
  // Inconnu : on garde le canal historique, on n'invente pas « carte ».
  assert.equal(resolvePaymentChannel("autre"), "mobile-money");
  assert.equal(resolvePaymentOutcome("SUCCESS"), "success");
  assert.equal(resolvePaymentOutcome("canceled"), "failure");
  assert.equal(resolvePaymentOutcome("n'importe quoi"), "pending");
});
