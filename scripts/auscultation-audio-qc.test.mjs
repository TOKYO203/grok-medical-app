import test from "node:test";
import assert from "node:assert/strict";
import { auditRecordings, parseMp3 } from "./auscultation-audio-qc.mjs";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const report = auditRecordings();

test("auscultation QA : les 9 extraits réels passent le contrôle qualité", () => {
  assert.equal(report.ok, true, report.errors.join("\n"));
  assert.equal(report.rows.length, 9);
});

test("auscultation QA : chaque extrait a une durée, un SNR et un format publiables", () => {
  for (const row of report.rows) {
    assert.ok(row.durationSec >= 3 && row.durationSec <= 12, `${row.id} : durée ${row.durationSec}`);
    assert.equal(row.sampleRate, 22050, `${row.id} : fréquence livrée`);
    assert.equal(row.bitrateKbps, 48, `${row.id} : débit`);
    assert.ok([4000, 8000].includes(row.sourceSampleRate), `${row.id} : fréquence source`);
    assert.ok(row.snrDb >= 10, `${row.id} : SNR ${row.snrDb}`);
    assert.ok(row.clippingPct <= 0.2, `${row.id} : écrêtage ${row.clippingPct}`);
  }
});

test("auscultation QA : les identifiants réels couvrent les signes clés", () => {
  const ids = new Set(report.rows.map((row) => row.id));
  for (const required of [
    "b1-b2-normal",
    "insuffisance-mitrale",
    "souffle-ejection-aortique",
    "insuffisance-aortique",
    "murmure-vesiculaire",
    "sibilances",
    "stridor",
    "craquements-haute-frequence",
    "craquements-basse-frequence",
  ]) {
    assert.ok(ids.has(required), `extrait manquant : ${required}`);
  }
});

test("auscultation QA : provenance et licences compatibles avec un usage commercial", () => {
  const data = JSON.parse(
    readFileSync(join(process.cwd(), "src/content/data/auscultation/_audio.json"), "utf8"),
  );
  const allowed = new Set(["ODC-BY 1.0", "CC BY 4.0"]);
  for (const [id, clip] of Object.entries(data.clips)) {
    const source = data.sources[clip.source];
    assert.ok(source, `${id} : source absente`);
    assert.ok(allowed.has(source.license), `${id} : licence ${source.license}`);
    assert.match(source.licenseUrl, /^https:\/\//);
    assert.match(source.url, /^https:\/\//);
    assert.ok((source.citation ?? "").length > 20, `${id} : citation absente`);
    assert.ok((clip.note ?? "").length > 20, `${id} : résumé clinique absent`);
    assert.ok((clip.limits ?? "").length > 20, `${id} : limites absentes`);
    assert.equal(clip.peaks.length, 240, `${id} : peaks`);
  }
});

test("auscultation QA : le budget audio reste sous 2 Mio", () => {
  assert.ok(report.totalBytes <= 2 * 1024 * 1024, `${report.totalBytes} octets`);
});

test("auscultation QA : le parseur MP3 relit correctement un extrait", () => {
  const path = join(process.cwd(), "public/audio/auscultation/b1-b2-normal.mp3");
  const mp3 = parseMp3(readFileSync(path));
  assert.equal(mp3.sampleRate, 22050);
  assert.equal(mp3.bitrateKbps, 48);
  assert.ok(mp3.durationSec > 4.8 && mp3.durationSec < 5.2);
});
