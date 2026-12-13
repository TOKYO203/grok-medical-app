/**
 * Garde d'HYDRATATION du lot visuel de /bibliotheque.
 *
 * Contexte (incident QA) : sur `/bibliotheque`, une session anonyme a déclenché
 * « Hydration failed because the server rendered text didn't match the client ».
 * Cause identifiée : `content-card.tsx` affichait le prix d'un deck verrouillé
 * via `detectPreferredCurrency()`, qui lit `navigator` — donc « MGA » côté
 * serveur (`navigator` absent, cf. src/content/pricing.ts:82) et « EUR » côté
 * client hors Madagascar (pricing.ts:85-92) : le texte du badge divergeait entre
 * le HTML serveur et l'hydratation.
 *
 * Ce test ne lance aucun navigateur : il lit les sources du lot visuel et
 * vérifie qu'aucune valeur non déterministe (horloge, aléatoire, API
 * navigateur, identifiant d'instance) ne peut entrer dans le rendu partagé
 * SSR/client. Il échoue si le badge de prix redevient dépendant du client.
 *
 * EXÉCUTION : `medical_test_run ["tests/bibliotheque-hydratation.test.ts"]`.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { coverVariant, hashCoverSeed } from "../src/components/content/specialty-variant.ts";

async function source(relativePath: string): Promise<string> {
  return readFile(new URL(`../${relativePath}`, import.meta.url), "utf8");
}

/**
 * Sources du lot visuel rendues des deux côtés (serveur puis client). Toute
 * lecture d'état navigateur y est interdite : elle ne peut produire qu'une
 * divergence d'hydratation.
 */
const SSR_SHARED_SOURCES = [
  "src/components/content/content-card.tsx",
  "src/components/content/specialty-cover.tsx",
  "src/components/content/specialty-variant.ts",
  "src/components/home/today-plan.tsx",
] as const;

/** Motifs interdits dans un rendu partagé SSR/client. */
const NON_DETERMINISTIC_PATTERNS: readonly { pattern: RegExp; why: string }[] = [
  { pattern: /\bMath\.random\s*\(/, why: "tirage aléatoire" },
  { pattern: /\bDate\.now\s*\(/, why: "horloge" },
  { pattern: /\bnew Date\s*\(\s*\)/, why: "horloge" },
  { pattern: /\bwindow\./, why: "API navigateur" },
  { pattern: /\blocalStorage\b/, why: "stockage navigateur" },
  { pattern: /\bnavigator\./, why: "API navigateur" },
  { pattern: /\buseId\s*\(/, why: "identifiant d'instance" },
  { pattern: /\buseSyncExternalStore\s*\(/, why: "source d'état externe" },
];

for (const relativePath of SSR_SHARED_SOURCES) {
  test(`${relativePath} — aucune valeur non déterministe dans le rendu partagé`, async () => {
    const text = await source(relativePath);
    for (const { pattern, why } of NON_DETERMINISTIC_PATTERNS) {
      assert.equal(
        pattern.test(text),
        false,
        `${relativePath} contient ${pattern} (${why}) : ce rendu est exécuté côté serveur ET côté client, une valeur dépendante de l'environnement provoque une erreur d'hydratation.`,
      );
    }
  });
}

test("content-card.tsx — le badge de prix verrouillé n'appelle plus detectPreferredCurrency", async () => {
  const text = await source("src/components/content/content-card.tsx");
  assert.equal(
    /\bdetectPreferredCurrency\b/.test(text),
    false,
    "content-card.tsx doit afficher le montant de référence MGA (déterministe) ; la conversion indicative en euros appartient à /tarifs, où la devise est un état choisi.",
  );
  // Le prix affiché reste le montant réellement facturé, jamais un prix inventé.
  assert.match(text, /formatPrice\(PRICES_MGA\.deck,\s*"MGA"\)/);
});

test("specialty-variant — la variation de couverture est un hash pur du seed", () => {
  const seeds = ["cardio-sca-l2", "pneumonie", "OM-C6F2C715", "", 0, 42] as const;
  for (const seed of seeds) {
    // Deux appels successifs, deux « contextes » : même résultat, aucun état.
    assert.deepEqual(coverVariant(seed), coverVariant(seed));
    assert.equal(hashCoverSeed(seed), hashCoverSeed(String(seed)));
    const metrics = coverVariant(seed);
    assert.ok(Math.abs(metrics.offsetX) <= 1.5, "décalage horizontal borné à 1,5 px");
    assert.ok(Math.abs(metrics.offsetY) <= 1.5, "décalage vertical borné à 1,5 px");
    assert.equal(metrics.backdropOpacity >= 0.9, true, "opacité de fond jamais sous 0,9");
  }
  // Séquences de seeds différentes → motifs indépendants du hasard de l'ordre.
  assert.equal(hashCoverSeed("a"), hashCoverSeed("a"));
  assert.notEqual(hashCoverSeed("a"), hashCoverSeed("b"));
});

test("today-plan.tsx — la planche 72 px ne dépend d'aucune progression hydratée", async () => {
  const text = await source("src/components/home/today-plan.tsx");
  // La planche reçoit une variante ISSUE DES PROPS (`kind`), jamais un index de
  // liste ni la progression : `SpecialtyCover` y est appelé sans `seed`.
  assert.match(text, /<SpecialtyCover decorative variant=\{kind\}/);
  assert.equal(
    /<SpecialtyCover[^>]*seed=/.test(text),
    false,
    "la planche du plan ne doit pas dépendre d'un seed calculé côté client.",
  );
});
