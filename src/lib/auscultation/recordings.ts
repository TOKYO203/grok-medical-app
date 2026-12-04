import audioJson from "@/content/data/auscultation/_audio.json";

/**
 * Enregistrements auscultatoires réels (extraits) + métadonnées de provenance
 * et de contrôle qualité.
 *
 * · `_audio.json` est GÉNÉRÉ (cf. scripts/auscultation-audio-qc.mjs) à partir des
 *   sources ouvertes : CirCor DigiScope (PhysioNet, ODC-BY 1.0) pour le cœur et
 *   SPRSound (CC BY 4.0) pour le poumon.
 * · Chaque extrait est recadré à 6 s, fondu de 15 ms et normalisé à −3 dBFS.
 *   Les métriques QC (SNR, écrêtage, bande passante, fréquence cardiaque) sont
 *   recalculées sur le fichier final, pas sur la source.
 * · Les fiches sans enregistrement réel restent jouées par le moteur de
 *   synthèse (`src/lib/auscultation/engine.ts`) et sont explicitement étiquetées
 *   « simulation » dans l'interface : aucun fichier n'est présenté comme un
 *   patient alors qu'il est synthétisé.
 */

export type RecordingSourceId = "circor" | "sprsound";

export type RecordingSource = {
  name: string;
  authors: string;
  publisher: string;
  year: number;
  url: string;
  license: string;
  licenseUrl: string;
  citation: string;
  changes: string;
};

export type RecordingSubject = {
  ageGroup?: string;
  ageYears?: number;
  sex?: string;
  site?: string;
  campaign?: string;
};

export type RecordingClip = {
  id: string;
  kind: "heart" | "lung";
  file: string;
  sourceFile: string;
  source: RecordingSourceId;
  /** Résumé clinique de ce qu'on entend réellement dans l'extrait. */
  note: string;
  /** Limites d'interprétation de l'extrait (âge, qualité, étiologie). */
  limits: string;
  subject: RecordingSubject;
  annotation?: string;
  clipStartSec: number;
  durationSec: number;
  /** Fréquence d'échantillonnage du fichier livré (MP3, 22 050 Hz). */
  sampleRate: number;
  /** Fréquence d'échantillonnage d'origine du capteur (4 ou 8 kHz). */
  sourceSampleRate: number;
  encoding: { format: "mp3"; bitrateKbps: number };
  peakDbfs: number;
  rmsDbfs: number;
  snrDb: number;
  clippingPct: number;
  bandwidthHz: number;
  heartRateBpm: number | null;
  /** 240 points normalisés (0–1) pour dessiner la forme d'onde sans décoder. */
  peaks: number[];
};

type AudioFile = {
  version: number;
  generatedAt: string;
  sources: Record<RecordingSourceId, RecordingSource>;
  clips: Record<string, RecordingClip>;
};

const DATA = audioJson as unknown as AudioFile;

export function listRecordingSources(): RecordingSource[] {
  return Object.values(DATA.sources);
}

export function recordingSource(id: RecordingSourceId): RecordingSource {
  return DATA.sources[id];
}

export function listRecordingClips(): RecordingClip[] {
  return Object.values(DATA.clips);
}

export function getRecordingClip(id: string): RecordingClip | undefined {
  return DATA.clips[id];
}

export function hasRecording(id: string): boolean {
  return Boolean(DATA.clips[id]);
}

export function recordingCount(): number {
  return Object.keys(DATA.clips).length;
}

/** Millisecondes → « 0:06 ». */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** 4000 → « 4 kHz », 8000 → « 8 kHz ». */
export function formatSampleRate(hz: number): string {
  return hz >= 1000 ? `${Math.round(hz / 100) / 10} kHz` : `${hz} Hz`;
}

export type QualityTier = "excellent" | "solide" | "correct" | "limite";

export const QUALITY_TIER_LABEL: Record<QualityTier, string> = {
  excellent: "Excellent",
  solide: "Solide",
  correct: "Correct",
  limite: "À écouter au casque",
};

/**
 * Notation QC volontairement simple et lisible par un étudiant :
 * le SNR (rapport signal/bruit) porte l'essentiel, l'écrêtage disqualifie.
 */
export function qualityTier(qc: Pick<RecordingClip, "snrDb" | "clippingPct">): QualityTier {
  if (qc.clippingPct >= 0.05) return "limite";
  if (qc.snrDb >= 25) return "excellent";
  if (qc.snrDb >= 19) return "solide";
  if (qc.snrDb >= 13) return "correct";
  return "limite";
}

export function qualityTierScore(tier: QualityTier): number {
  return { excellent: 4, solide: 3, correct: 2, limite: 1 }[tier];
}
