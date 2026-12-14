import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_PURCHASE_CURRENCY,
  formatPurchaseAmount,
  isMinorUnitCurrency,
  MISSING_AMOUNT,
  normalizeCurrency,
} from "./purchase-amount.ts";

/**
 * Défaut du 2026-12-13 : l'écran « Mes achats » affichait
 * `{amount.toLocaleString("fr-FR")} Ar` en dur. Une commande de 18,99 €
 * (stockée 1899 centimes) apparaissait donc « 1 899 Ar ».
 *
 * Les espaces produits par `Intl` en français sont des espaces fines
 * insécables : on les normalise avant de comparer, sinon le test vérifierait
 * l'implémentation d'ICU plutôt que le format voulu.
 */

function normalized(value: string): string {
  return value.replace(/[\s\u202f\u00a0]/g, " ");
}

test("une commande en euros s'affiche en euros (centimes convertis)", () => {
  // 1899 centimes = 18,99 € — l'abonnement trimestriel international.
  assert.equal(normalized(formatPurchaseAmount(1899, "EUR")), "18,99 €");
  assert.equal(normalized(formatPurchaseAmount(699, "EUR")), "6,99 €");
  // La devise en minuscules est tolérée (ligne SQL ou cache ancien).
  assert.equal(normalized(formatPurchaseAmount(1899, "eur")), "18,99 €");
});

test("une commande en Ariary garde le format historique « 15 000 Ar »", () => {
  assert.equal(normalized(formatPurchaseAmount(15_000, "MGA")), "15 000 Ar");
  assert.equal(normalized(formatPurchaseAmount(35_000, "MGA")), "35 000 Ar");
  // Sans devise (copies locales antérieures), on ne réinterprète PAS le
  // montant : l'absence vaut MGA, comme dans `billingIntervalForAmount`.
  assert.equal(normalized(formatPurchaseAmount(15_000, null)), "15 000 Ar");
  assert.equal(normalized(formatPurchaseAmount(15_000, undefined)), "15 000 Ar");
  assert.equal(normalized(formatPurchaseAmount(15_000, "  ")), "15 000 Ar");
});

test("le même nombre ne s'affiche pas pareil selon la devise", () => {
  // C'est exactement le défaut d'origine : 1899 ne veut pas dire 1 899 Ar.
  assert.notEqual(
    normalized(formatPurchaseAmount(1899, "EUR")),
    normalized(formatPurchaseAmount(1899, "MGA")),
  );
  assert.equal(normalized(formatPurchaseAmount(1899, "MGA")), "1 899 Ar");
});

test("une devise sans unité mineure connue reste lisible et ne lève jamais", () => {
  // Code ISO inconnu du runtime : montant brut + code, jamais une exception
  // (une page d'achats ne doit pas planter sur une ligne de données).
  const formatted = formatPurchaseAmount(1234, "ZZZ");
  assert.match(formatted, /ZZZ$/);
  assert.doesNotThrow(() => formatPurchaseAmount(0, "MGA"));
});

test("un montant illisible affiche une absence, pas un chiffre inventé", () => {
  assert.equal(formatPurchaseAmount(null, "EUR"), MISSING_AMOUNT);
  assert.equal(formatPurchaseAmount(undefined, "MGA"), MISSING_AMOUNT);
  assert.equal(formatPurchaseAmount(Number.NaN, "EUR"), MISSING_AMOUNT);
  assert.equal(formatPurchaseAmount("pas-un-nombre", "EUR"), MISSING_AMOUNT);
});

test("devise normalisée et interprétation du montant sont explicites", () => {
  assert.equal(normalizeCurrency(" eur "), "EUR");
  assert.equal(normalizeCurrency(null), DEFAULT_PURCHASE_CURRENCY);
  assert.equal(isMinorUnitCurrency("EUR"), true);
  assert.equal(isMinorUnitCurrency("MGA"), false);
  assert.equal(isMinorUnitCurrency(undefined), false);
});
