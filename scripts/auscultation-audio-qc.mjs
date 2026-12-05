/**
 * Contrôle qualité des enregistrements auscultatoires.
 *
 * · Vérifie la provenance (licence, citation, fichier source, limites).
 * · Lit les MP3 livrés dans `public/audio/auscultation` et contrôle leur
 *   structure : fréquence, débit, durée, nombre de trames.
 * · Contrôle les métriques publiées (SNR, écrêtage, crête, extension
 *   spectrale) mesurées sur le PCM AVANT encodage — un MP3 ne permet pas de
 *   les recalculer sans décodeur, et le budget interdit de livrer le WAV.
 * · Vérifie le budget total et l'unicité des sources.
 *
 * Usage : `npm run audio:qc` (le test `auscultation-audio-qc.test.mjs` appelle
 * la même fonction en CI).
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const ALLOWED_LICENSES = new Set(["ODC-BY 1.0", "CC BY 4.0"]);
export const MAX_TOTAL_BYTES = 2 * 1024 * 1024;

const BITRATE_TABLE = {
  // MPEG-1 Layer III
  "1-3": [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  // MPEG-2 / 2.5 Layer III
  "2-3": [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
const SAMPLE_RATES = {
  1: [44100, 48000, 32000],
  2: [22050, 24000, 16000],
  2.5: [11025, 12000, 8000],
};

/** Lit les en-têtes de trames MPEG Layer III et en déduit le format réel. */
export function parseMp3(buffer) {
  let offset = 0;
  if (buffer.toString("ascii", 0, 3) === "ID3") {
    const size = ((buffer[6] & 0x7f) << 21) | ((buffer[7] & 0x7f) << 14) | ((buffer[8] & 0x7f) << 7) | (buffer[9] & 0x7f);
    offset = 10 + size;
  }
  let frames = 0;
  let sampleRate = 0;
  let bitrateKbps = 0;
  let totalSamples = 0;
  while (offset + 4 <= buffer.length) {
    if (buffer[offset] !== 0xff || (buffer[offset + 1] & 0xe0) !== 0xe0) {
      offset += 1;
      continue;
    }
    const versionBits = (buffer[offset + 1] >> 3) & 0x03;
    const layerBits = (buffer[offset + 1] >> 1) & 0x03;
    if (versionBits === 1 || layerBits !== 1) {
      offset += 1;
      continue;
    }
    const version = versionBits === 3 ? 1 : versionBits === 2 ? 2 : 2.5;
    const bitrateIndex = (buffer[offset + 2] >> 4) & 0x0f;
    const rateIndex = (buffer[offset + 2] >> 2) & 0x03;
    const padding = (buffer[offset + 2] >> 1) & 0x01;
    const table = version === 1 ? BITRATE_TABLE["1-3"] : BITRATE_TABLE["2-3"];
    const kbps = table[bitrateIndex];
    const rate = SAMPLE_RATES[version]?.[rateIndex];
    if (!kbps || !rate) {
      offset += 1;
      continue;
    }
    const samplesPerFrame = version === 1 ? 1152 : 576;
    const frameLength = Math.floor((samplesPerFrame / 8) * ((kbps * 1000) / rate)) + padding;
    if (frameLength < 21 || offset + frameLength > buffer.length) break;
    frames += 1;
    totalSamples += samplesPerFrame;
    sampleRate = rate;
    bitrateKbps = kbps;
    offset += frameLength;
  }
  if (!frames) throw new Error("aucune trame MP3 valide");
  return {
    frames,
    sampleRate,
    bitrateKbps,
    durationSec: totalSamples / sampleRate,
  };
}

function readCatalogIds(rootDir) {
  const ids = new Set();
  for (const file of [
    "src/content/data/auscultation/_index.json",
    "src/content/data/auscultation/pulmonaire/_index.json",
  ]) {
    const path = join(rootDir, file);
    if (!existsSync(path)) continue;
    const json = JSON.parse(readFileSync(path, "utf8"));
    for (const sound of json.sounds ?? []) ids.add(sound.id);
  }
  return ids;
}

export function auditRecordings({ rootDir = ROOT } = {}) {
  const errors = [];
  const rows = [];
  const dataPath = join(rootDir, "src/content/data/auscultation/_audio.json");
  const data = JSON.parse(readFileSync(dataPath, "utf8"));
  const catalogIds = readCatalogIds(rootDir);
  let totalBytes = 0;

  for (const [id, clip] of Object.entries(data.clips)) {
    const fail = (message) => errors.push(`${id}: ${message}`);
    if (!catalogIds.has(id)) fail("identifiant absent des catalogues de fiches");
    if (!Array.isArray(clip.peaks) || clip.peaks.length !== 240) fail("peaks doit contenir 240 points");
    if (clip.peaks.some((p) => typeof p !== "number" || p < 0 || p > 1)) fail("peaks hors de [0,1]");
    if (!clip.note || clip.note.length < 20) fail("résumé clinique manquant");
    if (!clip.limits || clip.limits.length < 20) fail("limites d'interprétation manquantes");
    if (!clip.sourceFile) fail("fichier source non documenté");
    if (![4000, 8000].includes(clip.sourceSampleRate)) fail(`source : ${clip.sourceSampleRate} Hz`);
    if (clip.encoding?.format !== "mp3" || clip.encoding?.bitrateKbps !== 48) {
      fail("encodage MP3 48 kbit/s attendu");
    }

    const source = data.sources?.[clip.source];
    if (!source) fail(`source inconnue : ${clip.source}`);
    else {
      if (!ALLOWED_LICENSES.has(source.license)) fail(`licence non autorisée : ${source.license}`);
      if (!source.licenseUrl?.startsWith("https://")) fail("URL de licence absente");
      if (!source.citation || source.citation.length < 20) fail("citation absente");
      if (!source.url?.startsWith("https://")) fail("URL de source absente");
    }

    const audioPath = join(rootDir, "public", clip.file.replace(/^\//, ""));
    if (!existsSync(audioPath)) {
      fail("fichier audio absent");
      continue;
    }
    const bytes = statSync(audioPath).size;
    totalBytes += bytes;
    if (bytes < 8_000) fail("fichier audio anormalement petit");

    let mp3;
    try {
      mp3 = parseMp3(readFileSync(audioPath));
    } catch (error) {
      fail(`MP3 illisible (${error instanceof Error ? error.message : error})`);
      continue;
    }
    if (mp3.sampleRate !== 22050) fail(`fréquence livrée ${mp3.sampleRate} Hz (22050 attendu)`);
    if (mp3.bitrateKbps !== 48) fail(`débit livré ${mp3.bitrateKbps} kbit/s (48 attendu)`);
    if (Math.abs(mp3.durationSec - clip.durationSec) > 0.15) {
      fail(`durée divergente (MP3 ${mp3.durationSec.toFixed(2)} s vs JSON ${clip.durationSec} s)`);
    }
    if (clip.durationSec < 3 || clip.durationSec > 12) fail("durée hors budget 3–12 s");
    if (clip.snrDb < 10 || clip.snrDb > 50) fail(`SNR hors plage : ${clip.snrDb}`);
    if (clip.clippingPct > 0.2) fail("écrêtage supérieur à 0,2 %");
    if (clip.peakDbfs > -1.5 || clip.peakDbfs < -6) fail(`crête hors plage : ${clip.peakDbfs}`);
    if (clip.bandwidthHz < 150) fail("extension spectrale insuffisante");
    if (clip.peaks.length !== 240) fail("peaks");

    rows.push({
      id,
      source: clip.source,
      durationSec: mp3.durationSec,
      sampleRate: mp3.sampleRate,
      bitrateKbps: mp3.bitrateKbps,
      sourceSampleRate: clip.sourceSampleRate,
      snrDb: clip.snrDb,
      clippingPct: clip.clippingPct,
      bytes,
      ok: true,
    });
  }

  if (totalBytes > MAX_TOTAL_BYTES) {
    errors.push(`budget audio dépassé : ${(totalBytes / 1024 / 1024).toFixed(2)} Mio`);
  }
  const sourceFiles = Object.values(data.clips).map((c) => `${c.source}:${c.sourceFile}`);
  if (new Set(sourceFiles).size !== sourceFiles.length) {
    errors.push("un même fichier source est utilisé plusieurs fois");
  }

  return { ok: errors.length === 0, errors, rows, totalBytes, generatedAt: data.generatedAt };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = auditRecordings();
  for (const row of report.rows) {
    console.log(
      `${row.id.padEnd(30)} ${row.durationSec.toFixed(2)} s  ${row.sampleRate} Hz  ` +
        `${row.bitrateKbps} kbit/s (source ${row.sourceSampleRate} Hz)  ` +
        `SNR ${row.snrDb.toFixed(1).padStart(5)} dB  ${(row.bytes / 1024).toFixed(0)} Kio`,
    );
  }
  console.log(
    `\n${report.rows.length} enregistrements · ${(report.totalBytes / 1024).toFixed(0)} Kio · ` +
      `généré le ${report.generatedAt}`,
  );
  if (!report.ok) {
    console.error("\nÉCHEC :");
    for (const error of report.errors) console.error(" -", error);
    process.exitCode = 1;
  } else {
    console.log("Contrôle qualité : OK");
  }
}
