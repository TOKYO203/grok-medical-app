/* Contrat du moniteur ECG — verrous de rendu (QA 2026-12).
 *
 * `EcgMonitor.tsx` est un composant React : impossible à charger sous
 * `node --experimental-strip-types` (JSX). On verrouille donc ses invariants
 * par lecture de source, comme `waveform.test.ts` (précédent Session 12).
 *
 * Trois régressions corrigées ici, à ne pas réintroduire :
 *  1. mode papier = 12 dérivations SANS pléthysmogramme, 6 lignes de 24 mm ;
 *  2. panneau papier (vitesse, gain, créneau d'étalonnage) — un ECG sans
 *     références n'est pas interprétable ;
 *  3. axe des temps vrai : plus de compression du bloc multi-cycles, et
 *     période de défilement = largeur réelle du motif (plus de « saut » à
 *     chaque battement sur un Wenckebach / une FA).
 */

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const source = await readFile(
  new URL("../src/components/ecg/EcgMonitor.tsx", import.meta.url),
  "utf8",
);

function expectLiteral(literal) {
  assert.ok(source.includes(literal), "EcgMonitor.tsx doit contenir : " + literal);
}

test("mode papier : 6 dérivations frontales, sans pléthysmogramme, lignes de 24 mm", () => {
  expectLiteral('const PAPER_LEFT_LEADS = ["I", "II", "III", "aVR", "aVL", "aVF"] as const;');
  expectLiteral("const MONITOR_LEFT_LEADS = [...PAPER_LEFT_LEADS, \"PLETH\"] as const;");
  expectLiteral("const leftLeads = paperMode ? PAPER_LEFT_LEADS : MONITOR_LEFT_LEADS;");
  expectLiteral("const rowL = INNER_H / leftLeads.length;");
  expectLiteral("const INNER_H = 144;");
  expectLiteral("{leftLeads.map((lead, i) => leadNode(lead, TRACE_L, PAD_TOP + rowL * (i + 0.5)))}");
});

test("panneau papier : vitesse, gain et créneau d'étalonnage 1 mV", () => {
  expectLiteral('data-ecg-paper-panel=""');
  expectLiteral("{mmPerSec} mm/s");
  expectLiteral("{gain} mm/mV");
  expectLiteral("ÉTALONNAGE 1 mV");
  expectLiteral("L ${PANEL_X + 2} ${PAD_TOP + 100 - gain}");
});

test("mode papier : couleurs lisibles sur fond clair et motifs dupliqués scoppés par instance", () => {
  expectLiteral('const ecgColor = paperMode ? "#161616" : C_ECG;');
  expectLiteral('const labelColor = paperMode ? "#161616" : C_ECG;');
  expectLiteral("paperSmall${uid}");
  expectLiteral("paperBig${uid}");
  assert.ok(!source.includes('id="paperSmallGrid"'), "IDs de motif papier globaux interdits");
});

test("défilement : période du motif rendu, pas la durée d'un seul battement", () => {
  expectLiteral("const patternSec = cycles.II ? cycles.II.widthMm / mmPerSec : cycleSec;");
  expectLiteral("% patternSec) * mmPerSec");
  expectLiteral("[playing, cycleSec, patternSec, full, mmPerSec]");
});

test("multi-cycles à l'échelle vraie : aucune compression vers TRACE_MM", () => {
  expectLiteral("const multiCyclesCount = Math.max(");
  expectLiteral("cycles: multiCyclesCount");
  assert.ok(
    !source.includes("maxWidthMm: TRACE_MM"),
    "le bloc multi-cycles ne doit plus être compressé (axe des temps faux)",
  );
});

test("mode papier accessible par URL pour partage et QA", () => {
  expectLiteral('get("paper") === "1"');
  expectLiteral("setPaperMode(true)");
});
