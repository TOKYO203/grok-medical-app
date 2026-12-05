/* Garde-fou LOT 3 — finition du thème clair.
   - les jetons de champ existent dans les DEUX thèmes ;
   - la bordure de champ reste un indicateur non-textuel ≥ 3:1 (WCAG 1.4.11) ;
   - le texte secondaire (placeholder) reste AA sur le fond du champ ;
   - le composant de parcours n'utilise plus de couleurs réservées au sombre ;
   - le script de démarrage du thème évite tout flash au chargement. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const input = readFileSync(new URL("../src/components/ui/input.tsx", import.meta.url), "utf8");
const curriculum = readFileSync(
  new URL("../src/components/curriculum-tree.tsx", import.meta.url),
  "utf8",
);
const theme = readFileSync(new URL("../src/lib/theme.ts", import.meta.url), "utf8");
const root = readFileSync(new URL("../src/routes/__root.tsx", import.meta.url), "utf8");

function themeBlock(selector) {
  const start = styles.indexOf(selector);
  assert.notEqual(start, -1, `Sélecteur introuvable : ${selector}`);
  const open = styles.indexOf("{", start);
  const close = styles.indexOf("\n}", open);
  assert.notEqual(close, -1, `Bloc non fermé : ${selector}`);
  return styles.slice(open + 1, close);
}

function tokens(block) {
  const map = {};
  for (const line of block.split("\n")) {
    const match = line.match(/^\s*(--app-[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/);
    if (match) map[match[1]] = match[2];
  }
  return map;
}

function luminance(hex) {
  const channel = (value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return (
    0.2126 * channel(parseInt(hex.slice(1, 3), 16)) +
    0.7152 * channel(parseInt(hex.slice(3, 5), 16)) +
    0.0722 * channel(parseInt(hex.slice(5, 7), 16))
  );
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const light = tokens(themeBlock(":root"));
const dark = tokens(themeBlock('html[data-theme="dark"]'));

test("les jetons de champ existent dans les deux thèmes", () => {
  for (const [name, themeTokens] of [
    ["clair", light],
    ["sombre", dark],
  ]) {
    assert.ok(themeTokens["--app-field-bg"], `--app-field-bg manquant en ${name}`);
    assert.ok(themeTokens["--app-field-border"], `--app-field-border manquant en ${name}`);
    assert.notEqual(themeTokens["--app-field-bg"], themeTokens["--app-field-border"]);
  }
  assert.notEqual(light["--app-field-border"], dark["--app-field-border"]);
});

test("la bordure de champ reste perceptible (WCAG 1.4.11 ≥ 3:1)", () => {
  for (const [name, themeTokens] of [
    ["clair", light],
    ["sombre", dark],
  ]) {
    const ratio = contrast(themeTokens["--app-field-border"], themeTokens["--app-field-bg"]);
    assert.ok(
      ratio >= 3,
      `${name} : bordure de champ ${ratio.toFixed(2)}:1 < 3:1 sur le fond du champ`,
    );
  }
});

test("le texte secondaire reste AA sur le fond du champ", () => {
  for (const [name, themeTokens] of [
    ["clair", light],
    ["sombre", dark],
  ]) {
    for (const token of ["--app-subtle", "--app-muted"]) {
      const ratio = contrast(themeTokens[token], themeTokens["--app-field-bg"]);
      assert.ok(
        ratio >= 4.5,
        `${name} : ${token} ${ratio.toFixed(2)}:1 < 4,5:1 sur le fond du champ`,
      );
    }
  }
});

test("les champs partagés consomment les jetons de thème", () => {
  assert.match(input, /--app-field-bg/);
  assert.match(input, /--app-field-border/);
  assert.doesNotMatch(input, /#[0-9a-fA-F]{3,8}\b/);
});

test("le parcours n'utilise plus de couleurs réservées au thème sombre", () => {
  assert.doesNotMatch(curriculum, /zinc-\d/);
  assert.doesNotMatch(curriculum, /emerald-\d/);
  assert.doesNotMatch(curriculum, /#[0-9a-fA-F]{3,8}\b/);
  assert.match(curriculum, /border-primary\/50 bg-primary-soft text-primary/);
  assert.match(curriculum, /border-success\/40 bg-success\/10 text-success/);
});

test("le focus clavier global et le démarrage sans flash sont conservés", () => {
  assert.match(styles, /:where\(a, button, input, select, textarea, summary\):focus-visible/);
  assert.match(styles, /outline:\s*2px solid var\(--app-ring\)/);
  assert.match(theme, /THEME_BOOT_SCRIPT/);
  assert.match(root, /THEME_BOOT_SCRIPT/);
});
