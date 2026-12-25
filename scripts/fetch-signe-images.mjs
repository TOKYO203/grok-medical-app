#!/usr/bin/env node
/**
 * Récupère les ILLUSTRATIONS du livre « Signes & Syndromes » depuis Wikimedia
 * Commons, en n'acceptant QUE des licences compatibles avec un usage commercial
 * (CC0, domaine public, CC BY). Les licences CC BY-SA / NC / ND sont rejetées :
 * elles ne figurent pas dans la liste blanche éditoriale du dépôt
 * (AGENTS.md, « Règles images »).
 *
 * Le script est IDEMPOTENT : il ne retélécharge pas un fichier déjà présent et
 * dont la licence est inchangée. Il écrit :
 *   • public/imagerie/signes/<slug>.<ext>   — les images (actifs publics)
 *   • public/imagerie/signes/credits.json   — métadonnées de licence (QA)
 *   • public/imagerie/signes/CREDITS.md     — attribution lisible
 *
 * Usage :
 *   node scripts/fetch-signe-images.mjs            # télécharge ce qui manque
 *   node scripts/fetch-signe-images.mjs --dry-run  # vérifie seulement les licences
 *
 * ⚠️ Ce script n'est PAS exécuté par la CI : les images sont versionnées, la CI
 * vérifie seulement la cohérence (scripts/signes-book.test.mjs).
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT_DIR = join(ROOT, "public/imagerie/signes");
const API = "https://commons.wikimedia.org/w/api.php";
const USER_AGENT = "OptimusEdu/1.0 (educational medical atlas; https://optimus.carabin.workers.dev)";

/** Licences acceptées (liste blanche, jamais une liste noire). */
const LICENSE_WHITELIST = new Set([
  "cc0",
  "public domain",
  "cc by 1.0",
  "cc by 2.0",
  "cc by 2.5",
  "cc by 3.0",
  "cc by 4.0",
]);

/**
 * MANIFESTE — chaque image est rattachée à UNE fiche et porte une légende
 * descriptive, volontairement factuelle : elle décrit ce qui est visible, sans
 * poser de diagnostic définitif.
 */
const MANIFEST = [
  {
    slug: "caput-medusae",
    itemId: "insuffisance-hepatique",
    file: "ఉదరకుడ్యంలో ఉబ్బుసిరలు ( Caput Medusae ).jpeg",
    alt: "Veines abdominales dilatées et sinueuses dessinant une couronne autour de l'ombilic.",
    caption:
      "Circulation veineuse collatérale abdominale (« tête de Méduse ») : les veines de la paroi se dilatent lorsque le sang portal cherche un chemin vers la circulation générale.",
  },
  {
    slug: "ictere-scleral",
    itemId: "insuffisance-hepatique",
    file: "Jaundice eye.jpg",
    authorOverride: "Créateur non identifié ; source créditée : CDC / Dr. Thomas F. Sellers / Emory University",
    alt: "Coloration jaune de la sclère, recadrée sur l'œil.",
    caption:
      "Ictère scléral : la bilirubine se dépose d'abord dans la sclère, ce qui en fait un signe précoce d'hyperbilirubinémie.",
  },
  {
    slug: "spider-nevus",
    itemId: "insuffisance-hepatique",
    file: "Spider nevus.jpg",
    alt: "Angiome stellaire cutané avec un point central et des vaisseaux radiés.",
    caption:
      "Angiome stellaire (spider nevus) : vaisseau central et ramifications en toile. Fréquent dans l'hypertension portale et les états hyperœstrogéniques.",
  },
  {
    slug: "acromegalie-mains",
    itemId: "acromegalie",
    file: "Acromegaly hands.JPEG",
    alt: "Mains élargies avec doigts épais, typiques de l'acromégalie.",
    caption:
      "Mains acromégaliques : élargissement des extrémités et épaississement des doigts liés à l'hypersécrétion d'hormone de croissance.",
  },
  {
    slug: "hemorragies-en-echarde",
    itemId: "osler",
    file: "Splinter hemorrhage.jpg",
    alt: "Traits rouges fins et longitudinaux sous l'ongle.",
    caption:
      "Hémorragies en échardes : fines stries longitudinales sous l'ongle, décrites dans l'endocardite infectieuse mais non spécifiques.",
  },
  {
    slug: "taches-de-koplik",
    itemId: "koplik",
    file: "Koplik spots, measles 6111 lores.jpg",
    alt: "Petites taches blanches entourées d'un halo rouge sur la muqueuse jugale.",
    caption:
      "Taches de Koplik : petites lésions blanches sur fond érythémateux de la muqueuse jugale, dans la rougeole, avant l'éruption.",
  },
  {
    slug: "signe-du-poignet-marfan",
    itemId: "marfan",
    file: "Steinberg and Walker-Murdoch tests.jpg",
    alt: "Test du poignet : le pouce recouvre l'ongle du cinquième doigt.",
    caption:
      "Signe du poignet (Walker-Murdoch) : le pouce chevauche l'ongle du cinquième doigt. Indice d'hyperlaxité et de morphologie marfanoïde.",
  },
  {
    slug: "signe-de-cullen",
    itemId: "pancreatite",
    file: "Cullen's sign.jpg",
    alt: "Ecchymose bleutée autour de l'ombilic.",
    caption:
      "Signe de Cullen : ecchymose péri-ombilicale, signe tardif d'hémorragie rétropéritonéale (pancréatite aiguë hémorragique notamment).",
  },
  {
    slug: "signe-de-grey-turner",
    itemId: "pancreatite",
    file: "Hemorrhagic pancreatitis - Grey Turner's sign.jpg",
    alt: "Ecchymose des flancs chez un patient.",
    caption:
      "Signe de Grey Turner : ecchymose des flancs, également tardive et de mauvais pronostic dans la pancréatite hémorragique.",
  },
  {
    slug: "sclerodactylie",
    itemId: "crest",
    file: "Systemic sclerosis finger.jpg",
    alt: "Doigt à peau tendue et épaissie, avec une ulcération digitale.",
    caption:
      "Doigt sclérodermique : peau indurée et tendue, perte des plis cutanés et ulcération digitale — lésion caractéristique de la sclérodermie systémique.",
  },
  {
    slug: "calcinose-crest",
    itemId: "crest",
    file: "Calcinosis of CREST syndrome.jpg",
    alt: "Radiographie de la main montrant des opacités calciques péri-articulaires.",
    caption:
      "Calcinose des doigts : opacités calciques péri-articulaires visibles sur la radiographie, composante du syndrome CREST.",
  },
  {
    slug: "tophus-goutteux",
    itemId: "goutte",
    file: "Tophaceous gout of Lt MTP joint, elder female patient, Thailand.jpg",
    alt: "Tuméfaction blanchâtre sur l'articulation métatarso-phalangienne.",
    caption:
      "Tophus goutteux : dépôt d'urate de sodium sous-cutané, visible au stade chronique de la goutte.",
  },
  {
    slug: "phenomene-de-raynaud",
    itemId: "raynaud",
    file: "Raynaud's phenomenon 1.jpg",
    alt: "Doigts blancs puis cyanosés après exposition au froid.",
    caption:
      "Phénomène de Raynaud : pâleur puis cyanose paroxystique des extrémités au froid, par vasoconstriction digitale.",
  },
  {
    slug: "kawasaki-schema",
    itemId: "kawasaki",
    file: "Kawasaki symptoms D.jpg",
    alt: "Érythème palmaires et des doigts.",
    caption:
      "Érythème palmaire de la maladie de Kawasaki : rougeur diffuse des paumes et des doigts, observée à la phase aiguë.",
  },
];

const dryRun = process.argv.includes("--dry-run");

function stripHtml(value) {
  return String(value ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeLicense(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function isWhitelisted(licenseShortName) {
  return LICENSE_WHITELIST.has(normalizeLicense(licenseShortName));
}

async function api(titles) {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    prop: "imageinfo",
    iiprop: "url|extmetadata|size",
    iiurlwidth: "1100",
    titles: titles.map((title) => `File:${title}`).join("|"),
  });
  const response = await fetch(`${API}?${params.toString()}`, {
    headers: { "user-agent": USER_AGENT },
  });
  if (!response.ok) throw new Error(`Commons API ${response.status}`);
  return response.json();
}

function creditFor(entry, page) {
  const info = page.imageinfo?.[0];
  if (!info) throw new Error(`aucune image pour « ${entry.file} »`);
  const meta = info.extmetadata ?? {};
  const license = stripHtml(meta.LicenseShortName?.value) || "inconnue";
  const rawAuthor = stripHtml(meta.Artist?.value);
  const author = entry.authorOverride || rawAuthor;
  if (!author || /^(?:unknown author|auteur inconnu)/i.test(author)) {
    throw new Error("auteur non identifié : ajouter une attribution documentée pour " + entry.file);
  }
  const sourceUrl = `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(entry.file).replace(/%20/g, "_")}`;
  const downloadUrl = String(info.thumburl ?? info.url).split("?")[0];
  const rawLicenseUrl = stripHtml(meta.LicenseUrl?.value);
  const licenseUrl = rawLicenseUrl.startsWith("http://")
    ? rawLicenseUrl.replace("http://", "https://")
    : rawLicenseUrl;
  if (!sourceUrl.startsWith("https://") || !downloadUrl.startsWith("https://")) {
    throw new Error("URL non HTTPS pour " + entry.file);
  }
  if (license !== "Public domain" && !licenseUrl.startsWith("https://creativecommons.org/")) {
    throw new Error("URL de licence CC absente ou non HTTPS pour " + entry.file);
  }
  return {
    slug: entry.slug,
    itemId: entry.itemId,
    fileTitle: page.title,
    src: `/imagerie/signes/${entry.slug}.${info.thumbmime === "image/png" ? "png" : "jpg"}`,
    width: info.thumbwidth,
    height: info.thumbheight,
    license,
    licenseUrl,
    author,
    sourceUrl,
    alt: entry.alt,
    caption: entry.caption,
    downloadUrl,
  };
}

async function download(url, destination) {
  const response = await fetch(url, { headers: { "user-agent": USER_AGENT } });
  if (!response.ok) throw new Error(`téléchargement ${response.status} : ${url}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length < 5_000) throw new Error(`image suspecte (${buffer.length} octets) : ${url}`);
  writeFileSync(destination, buffer);
  return buffer.length;
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const credits = [];
  const failures = [];

  for (let index = 0; index < MANIFEST.length; index += 5) {
    const batch = MANIFEST.slice(index, index + 5);
    const payload = await api(batch.map((entry) => entry.file));
    const pages = Object.values(payload.query?.pages ?? {});
    const byTitle = new Map(pages.map((page) => [page.title.replace(/^File:/, ""), page]));

    for (const entry of batch) {
      const page =
        byTitle.get(entry.file) ??
        byTitle.get(entry.file.replace(/_/g, " ")) ??
        pages.find((candidate) => candidate.title.includes(entry.slug));
      try {
        if (!page || page.missing !== undefined) throw new Error("fichier introuvable sur Commons");
        const credit = creditFor(entry, page);
        if (!isWhitelisted(credit.license)) {
          throw new Error(`licence refusée « ${credit.license} » (licences acceptées : CC0, DP, CC BY)`);
        }
        credits.push(credit);
        const destination = join(OUT_DIR, credit.src.split("/").pop());
        if (!dryRun && !existsSync(destination)) {
          const size = await download(credit.downloadUrl, destination);
          console.log(`[image] ${credit.slug} — ${credit.license} — ${(size / 1024).toFixed(0)} Kio`);
        } else {
          console.log(`[image] ${credit.slug} — ${credit.license} — déjà présente`);
        }
      } catch (error) {
        failures.push(`${entry.slug} : ${error.message}`);
        console.error(`[image] ÉCHEC ${entry.slug} : ${error.message}`);
      }
    }
  }

  if (dryRun) {
    if (failures.length > 0) process.exitCode = 1;
    return;
  }

  credits.sort((a, b) => a.slug.localeCompare(b.slug));
  const payload = { schemaVersion: 1, generatedBy: "scripts/fetch-signe-images.mjs", images: credits };
  writeFileSync(join(OUT_DIR, "credits.json"), `${JSON.stringify(payload, null, 2)}\n`);

  const markdown = [
    "# Crédits des illustrations — Livre des signes & syndromes",
    "",
    "Toutes les images proviennent de Wikimedia Commons et sont réutilisables",
    "commercialement sous CC0, domaine public ou CC BY (voir chaque ligne).",
    "Elles sont récupérées sous forme de miniatures Commons (largeur cible de 1 100 px au maximum) ; aucune retouche locale supplémentaire n'est appliquée après téléchargement.",
    "",
    "| Fiche | Fichier local | Œuvre | Auteur | Licence | Source |",
    "|---|---|---|---|---|---|",
    ...credits.map((credit) => {
      const licenseHref = credit.licenseUrl || credit.sourceUrl + "#Licensing";
      return "| `" + credit.itemId + "` | `" + credit.src + "` | " + credit.fileTitle.replace(/^File:/, "") + " | " + credit.author + " | [" + credit.license + "](" + licenseHref + ") | [Commons](" + credit.sourceUrl + ") |";
    }),
    "",
    "> Les images de patients sont des documents pédagogiques publiés : aucune",
    "> donnée nominative n'est associée, et l'application ne les présente jamais",
    "> comme un diagnostic définitif.",
    "",
  ].join("\n");
  writeFileSync(join(OUT_DIR, "CREDITS.md"), markdown);
  console.log(`[image] ${credits.length} crédit(s) écrits dans public/imagerie/signes/`);
  if (failures.length > 0) {
    console.error(failures.join("\n"));
    process.exitCode = 1;
  }
}

await main();
