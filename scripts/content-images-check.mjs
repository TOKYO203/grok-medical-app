#!/usr/bin/env node
/**
 * Contrôle automatique des licences d'images du corpus.
 *
 * Pourquoi ce script existe : 15 images sur 41 étaient juridiquement non
 * diffusables (CC BY-SA hors liste fermée, attribution absente) et AUCUN
 * contrôle automatique ne les détectait. Le Lot 11 (illustrations) ne pouvait
 * donc pas démarrer proprement.
 *
 * Politique (alignée sur AGENTS.md, section imagerie) :
 *   - licences autorisées : CC0, domaine public, CC BY (toutes versions) ;
 *   - CC BY-SA, CC BY-NC, CC BY-ND refusées (hors liste fermée / non commercial
 *     / pas de dérivés) ;
 *   - chaque image exige un auteur, une licence, une source HTTPS et une date de
 *     vérification (`verifiedAt`, AAAA-MM-JJ) ;
 *   - une fiche sans image passe.
 *
 * Modes :
 *   (défaut)    audite tout le corpus, rapporte, sort 0 ;
 *   --strict    audite tout le corpus, sort 1 si au moins une image échoue ;
 *   --staged    n'audite que les fiches indexées sous private/content, sort 1 si
 *               une image échoue. Utilisé par le commit du Hub : une fiche ne
 *               peut pas être publiée avec une illustration non assainie, sans
 *               bloquer les fiches sans image.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CONTENT_DIR = path.join(ROOT, "private/content");
const VERIFIED_AT = /^\d{4}-\d{2}-\d{2}$/;

export const IMAGE_CODES = Object.freeze({
  CREDIT_MISSING: "IMAGE_CREDIT_MISSING",
  AUTHOR_MISSING: "IMAGE_AUTHOR_MISSING",
  LICENSE_MISSING: "IMAGE_LICENSE_MISSING",
  LICENSE_SHARE_ALIKE: "IMAGE_LICENSE_SHARE_ALIKE",
  LICENSE_NONCOMMERCIAL: "IMAGE_LICENSE_NONCOMMERCIAL",
  LICENSE_NODERIV: "IMAGE_LICENSE_NODERIV",
  LICENSE_UNKNOWN: "IMAGE_LICENSE_UNKNOWN",
  SOURCE_INVALID: "IMAGE_SOURCE_INVALID",
  VERIFIED_AT_MISSING: "IMAGE_VERIFIED_AT_MISSING",
  SRC_HOST_NOT_ALLOWED: "IMAGE_SRC_HOST_NOT_ALLOWED",
});

/**
 * Where an <img> may point: a local `/...` public asset, or the exact external
 * hosts allowed by the CSP (`img-src`) for hotlinked clinical photos.
 */
const ALLOWED_IMAGE_SRC_HOSTS = Object.freeze([
  "wwwn.cdc.gov",
  "phil.cdc.gov",
  "commons.wikimedia.org",
  "upload.wikimedia.org",
  "thumb.wikimedia.org",
]);

export function isAllowedImageSrc(value) {
  if (typeof value !== "string" || value.trim() === "") return false;
  const raw = value.trim();
  if (raw.startsWith("/") && !raw.startsWith("//")) return true;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase();
    return ALLOWED_IMAGE_SRC_HOSTS.some((allowed) => host === allowed || host.endsWith("." + allowed));
  } catch {
    return false;
  }
}

function normalizeLicense(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/creative commons/g, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** True when the licence is in the closed allowed list (CC0 / PD / CC BY). */
export function isAllowedLicense(value) {
  const normalized = normalizeLicense(value);
  if (normalized === "") return false;
  if (/^cc0( \d(\.\d)?)?$/.test(normalized)) return true;
  if (/^(public domain|pd)$/.test(normalized)) return true;
  if (/^cc by( \d(\.\d)?)?$/.test(normalized)) return true;
  return false;
}

function isShareAlike(value) {
  return /\bsa\b/.test(normalizeLicense(value));
}
function isNonCommercial(value) {
  return /\bnc\b/.test(normalizeLicense(value));
}
function isNoDerivatives(value) {
  return /\bnd\b/.test(normalizeLicense(value));
}

function isHttpsUrl(value) {
  if (typeof value !== "string" || value.trim() === "") return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Validate one image entry. Returns an array of `{ code, detail }`.
 * Exported for the unit tests.
 */
export function evaluateImage(image) {
  const problems = [];
  if (!isAllowedImageSrc(image && image.src)) {
    problems.push({ code: IMAGE_CODES.SRC_HOST_NOT_ALLOWED, detail: `src "${image && image.src}" doit être local ou un hôte image autorisé (CDC PHIL, Wikimedia)` });
  }
  const credit = image && typeof image.credit === "object" && image.credit !== null ? image.credit : null;
  if (credit === null) {
    problems.push({ code: IMAGE_CODES.CREDIT_MISSING, detail: "credit object is missing" });
    return problems;
  }
  if (typeof credit.author !== "string" || credit.author.trim() === "") {
    problems.push({ code: IMAGE_CODES.AUTHOR_MISSING, detail: "credit.author is required" });
  }
  if (typeof credit.license !== "string" || credit.license.trim() === "") {
    problems.push({ code: IMAGE_CODES.LICENSE_MISSING, detail: "credit.license is required" });
  } else if (isShareAlike(credit.license)) {
    problems.push({ code: IMAGE_CODES.LICENSE_SHARE_ALIKE, detail: `licence "${credit.license}" hors liste fermée (CC BY-SA interdit)` });
  } else if (isNonCommercial(credit.license)) {
    problems.push({ code: IMAGE_CODES.LICENSE_NONCOMMERCIAL, detail: `licence "${credit.license}" non commerciale interdite` });
  } else if (isNoDerivatives(credit.license)) {
    problems.push({ code: IMAGE_CODES.LICENSE_NODERIV, detail: `licence "${credit.license}" sans dérivés interdite` });
  } else if (!isAllowedLicense(credit.license)) {
    problems.push({ code: IMAGE_CODES.LICENSE_UNKNOWN, detail: `licence "${credit.license}" hors liste autorisée` });
  }
  if (!isHttpsUrl(credit.sourceUrl)) {
    problems.push({ code: IMAGE_CODES.SOURCE_INVALID, detail: "credit.sourceUrl doit être une URL HTTPS valide" });
  }
  const verifiedAt = credit.verifiedAt ?? image.verifiedAt;
  if (typeof verifiedAt !== "string" || !VERIFIED_AT.test(verifiedAt)) {
    problems.push({ code: IMAGE_CODES.VERIFIED_AT_MISSING, detail: "credit.verifiedAt (AAAA-MM-JJ) est requis" });
  }
  return problems;
}

function walkJson(directory, out = []) {
  if (!fs.existsSync(directory)) return out;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) walkJson(full, out);
    else if (entry.isFile() && entry.name.endsWith(".json")) out.push(full);
  }
  return out;
}

function stagedContentFiles() {
  try {
    const output = execFileSync("git", ["diff", "--cached", "--name-only", "-z", "--", "private/content"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    return output
      .split("\u0000")
      .map((value) => value.trim())
      .filter((value) => value !== "");
  } catch {
    return [];
  }
}

function main(argv) {
  const strict = argv.includes("--strict");
  const staged = argv.includes("--staged");
  const only = staged ? new Set(stagedContentFiles()) : null;

  const files = walkJson(CONTENT_DIR).filter((file) => {
    if (only === null) return true;
    const relative = path.relative(ROOT, file).replace(/\\/g, "/");
    return only.has(relative);
  });

  const findings = [];
  let imageCount = 0;
  let fichesWithImages = 0;

  for (const file of files) {
    const relative = path.relative(ROOT, file).replace(/\\/g, "/");
    let payload;
    try {
      payload = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (error) {
      findings.push({ file: relative, src: "(json)", code: "IMAGE_JSON_INVALID", detail: error.message });
      continue;
    }
    const images = Array.isArray(payload.images) ? payload.images : [];
    if (images.length === 0) continue;
    fichesWithImages += 1;
    for (const image of images) {
      imageCount += 1;
      const src = typeof image?.src === "string" ? image.src : "(no src)";
      for (const problem of evaluateImage(image)) {
        findings.push({ file: relative, src, code: problem.code, detail: problem.detail });
      }
    }
  }

  for (const finding of findings) {
    console.log(`FAIL ${finding.file} :: ${finding.src} :: ${finding.code} :: ${finding.detail}`);
  }
  console.log(
    `Images: ${imageCount} dans ${fichesWithImages} fiche(s), ${findings.length} anomalie(s) sur ${files.length} fichier(s) audité(s).`,
  );

  const blocking = strict || staged;
  if (blocking && findings.length > 0) {
    console.error("Licences d'images: assainir les crédits avant publication.");
    return 1;
  }
  if (findings.length > 0) {
    console.log("Mode rapport: aucune sortie en erreur (utiliser --strict pour bloquer).");
  }
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  process.exit(main(process.argv.slice(2)));
}
