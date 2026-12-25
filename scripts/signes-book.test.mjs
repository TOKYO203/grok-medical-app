/**
 * Garde-fou du LIVRE « Signes & Syndromes ».
 *
 * Trois pannes silencieuses sont possibles avec un sommaire statique :
 *   1. une fiche n'apparaît dans AUCUN chapitre (invisible dans le livre) ;
 *   2. une fiche apparaît dans DEUX chapitres (comptée deux fois, progression
 *      faussée) ;
 *   3. une illustration est référencée mais absente du disque, ou sa licence
 *      n'autorise pas l'usage commercial (CC BY-NC/ND, CC BY-SA interdit par la
 *      charte images du dépôt).
 *
 * Ce test transforme ces trois pannes en échec de CI. Il vérifie aussi que
 * chaque image porte une légende, un texte alternatif et un crédit cohérent
 * avec `public/imagerie/signes/credits.json`.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const BOOK_PATH = join(ROOT, "src/content/data/signes/chapters.json");
const MANIFEST_PATH = join(ROOT, "public/content/signes/_index.json");
const ASSET_DIR = join(ROOT, "private/content/signes");
const IMAGE_DIR = join(ROOT, "public/imagerie/signes");
const CREDITS_PATH = join(IMAGE_DIR, "credits.json");

const book = JSON.parse(readFileSync(BOOK_PATH, "utf8"));
const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
const credits = JSON.parse(readFileSync(CREDITS_PATH, "utf8"));

/** Licences acceptées pour un usage commercial (charte images du dépôt). */
const ACCEPTED_LICENSES = new Set([
  "cc0",
  "public domain",
  "cc by 1.0",
  "cc by 2.0",
  "cc by 2.5",
  "cc by 3.0",
  "cc by 4.0",
]);

const manifestIds = Object.values(manifest.categories ?? {}).flat();
const chapterIds = book.chapters.flatMap((chapter) => chapter.ids);

test("le sommaire est lisible et chaque chapitre est complet", () => {
  assert.equal(book.schemaVersion, 1);
  assert.ok(Array.isArray(book.chapters) && book.chapters.length >= 10, "sommaire trop pauvre");

  const seenIds = new Set();
  const seenOrders = new Set();
  for (const chapter of book.chapters) {
    assert.match(chapter.id, /^[a-z0-9-]+$/, `id de chapitre invalide : ${chapter.id}`);
    assert.ok(chapter.title?.trim(), `${chapter.id} : titre manquant`);
    assert.ok(chapter.subtitle?.trim(), `${chapter.id} : sous-titre manquant`);
    assert.ok(chapter.description?.trim(), `${chapter.id} : description manquante`);
    assert.ok(chapter.icon?.trim(), `${chapter.id} : icône manquante`);
    assert.ok(Number.isInteger(chapter.order) && chapter.order > 0, `${chapter.id} : ordre invalide`);
    assert.ok(Array.isArray(chapter.ids) && chapter.ids.length > 0, `${chapter.id} : aucune fiche`);

    assert.equal(seenIds.has(chapter.id), false, `id de chapitre dupliqué : ${chapter.id}`);
    assert.equal(seenOrders.has(chapter.order), false, `ordre de chapitre dupliqué : ${chapter.order}`);
    seenIds.add(chapter.id);
    seenOrders.add(chapter.order);
  }
});

test("chaque fiche du manifeste appartient à UN chapitre, et un seul", () => {
  assert.equal(chapterIds.length, new Set(chapterIds).size, "une fiche est présente dans deux chapitres");

  const mapped = new Set(chapterIds);
  const missing = manifestIds.filter((id) => !mapped.has(id));
  const unknown = chapterIds.filter((id) => !manifestIds.includes(id));

  assert.deepEqual(missing, [], `fiches absentes du sommaire : ${missing.join(", ")}`);
  assert.deepEqual(unknown, [], `ids du sommaire inconnus du manifeste : ${unknown.join(", ")}`);
  assert.equal(chapterIds.length, manifestIds.length, "le sommaire ne couvre pas tout le manifeste");
});

test("chaque illustration référencée existe, est créditée et correctement licenciée", () => {
  const bySrc = new Map(credits.images.map((image) => [image.src, image]));
  let referenced = 0;

  for (const entry of credits.images) {
    const license = String(entry.license ?? "").toLowerCase();
    assert.ok(
      ACCEPTED_LICENSES.has(license),
      `${entry.slug} : licence « ${entry.license} » non autorisée pour un usage commercial`,
    );
    assert.ok(entry.author?.trim(), `${entry.slug} : auteur manquant`);
    assert.ok(!/^(?:unknown author|auteur inconnu)/i.test(entry.author), `${entry.slug} : attribution générique non documentée`);
    assert.ok(entry.downloadUrl?.startsWith("https://"), `${entry.slug} : URL de téléchargement non HTTPS`);
    if (license === "public domain") {
      assert.equal(entry.licenseUrl ?? "", "", `${entry.slug} : ne pas inventer une URL de licence CC pour le domaine public`);
    } else {
      assert.ok((entry.licenseUrl ?? "").startsWith("https://creativecommons.org/"), `${entry.slug} : URL de licence CC absente ou non HTTPS`);
    }
    assert.ok(entry.caption?.trim(), `${entry.slug} : légende manquante`);
    assert.ok(entry.alt?.trim(), `${entry.slug} : texte alternatif manquant`);
    assert.match(entry.sourceUrl, /^https:\/\/commons\.wikimedia\.org\//, `${entry.slug} : source non Commons`);
    assert.equal(entry.src, `/imagerie/signes/${entry.src.split("/").pop()}`, `${entry.slug} : chemin incohérent`);

    const file = join(ROOT, "public", entry.src);
    assert.ok(existsSync(file), `image absente du disque : ${entry.src}`);
    const bytes = statSync(file).size;
    assert.ok(bytes > 4_000, `${entry.src} : fichier suspect (${bytes} octets)`);
    assert.ok(bytes < 700 * 1024, `${entry.src} : image trop lourde (${Math.round(bytes / 1024)} Kio)`);
  }

  for (const id of manifestIds) {
    const item = JSON.parse(readFileSync(join(ASSET_DIR, `${id}.json`), "utf8"));
    if (!item.images) continue;
    assert.ok(Array.isArray(item.images), `${id} : images doit être un tableau`);
    for (const image of item.images) {
      referenced += 1;
      assert.ok(image.src?.startsWith("/imagerie/signes/"), `${id} : chemin d'image inattendu`);
      assert.ok(image.caption?.trim(), `${id} : image sans légende`);
      assert.ok(image.alt?.trim(), `${id} : image sans texte alternatif`);
      assert.ok(existsSync(join(ROOT, "public", image.src)), `${id} : image absente (${image.src})`);
      const credit = bySrc.get(image.src);
      assert.ok(credit, `${id} : image absente de credits.json (${image.src})`);
      assert.equal(image.credit?.license, credit.license, `${id} : licence désynchronisée`);
      assert.equal(image.credit?.author, credit.author, `${id} : auteur désynchronisé`);
      assert.equal(image.credit?.sourceUrl, credit.sourceUrl, `${id} : source désynchronisée`);
      assert.equal(image.credit?.licenseUrl ?? "", credit.licenseUrl ?? "", `${id} : URL de licence désynchronisée`);
      assert.ok(
        ACCEPTED_LICENSES.has(String(image.credit?.license ?? "").toLowerCase()),
        `${id} : licence d'image interdite (${image.credit?.license})`,
      );
    }
  }

  assert.ok(referenced >= credits.images.length, "des images créditées ne sont utilisées par aucune fiche");
  assert.ok(referenced > 0, "aucune illustration n'est rattachée aux fiches");
});

test("les crédits lusibles et la licence sont publiés avec les images", () => {
  const creditsMarkdown = join(IMAGE_DIR, "CREDITS.md");
  assert.ok(existsSync(creditsMarkdown), "CREDITS.md manquant dans public/imagerie/signes/");
  const markdown = readFileSync(creditsMarkdown, "utf8");
  for (const entry of credits.images) {
    assert.ok(markdown.includes(entry.itemId), `CREDITS.md ne cite pas la fiche ${entry.itemId}`);
    const licenseHref = entry.licenseUrl || entry.sourceUrl + "#Licensing";
    assert.ok(
      markdown.includes("[" + entry.license + "](" + licenseHref + ")"),
      `CREDITS.md ne lie pas la preuve de licence ${entry.license} pour ${entry.slug}`,
    );
  }
  // Aucune image orpheline téléchargée mais non créditée.
  const files = readdirSync(IMAGE_DIR).filter((name) => /\.(jpe?g|png)$/i.test(name));
  const credited = new Set(credits.images.map((entry) => entry.src.split("/").pop()));
  const orphans = files.filter((name) => !credited.has(name));
  assert.deepEqual(orphans, [], `images présentes mais non créditées : ${orphans.join(", ")}`);
});
