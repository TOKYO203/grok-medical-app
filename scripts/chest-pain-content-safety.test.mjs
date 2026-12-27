import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const fiche = JSON.parse(
  readFileSync(
    new URL("../private/content/demarches/douleur-thoracique.json", import.meta.url),
    "utf8",
  ),
);

const section = (id) => fiche.sections.find((item) => item.id === id);
const source = (id) => fiche.sources.find((item) => item.id === id);
const flashcard = (id) => fiche.flashcards.find((item) => item.id === id);

test("chest-pain troponin explanation does not claim that troponin dates injury", () => {
  const text = section("etiologie").blocks[2].rows[1][2];
  assert.match(text, /99e percentile supérieur de référence/);
  assert.match(text, /hausse et\/ou une baisse/);
  assert.match(text, /arguments d'ischémie/);
  assert.doesNotMatch(text, /datent l'atteinte myocardique/i);
  assert.ok(source("s10")?.url.includes("jacc.2026.07.025"));
});

test("antithrombotic safety message is conditional, not a blanket prohibition", () => {
  const text = section("conduite").blocks[1].text;
  assert.match(text, /syndrome aortique aigu/);
  assert.match(text, /risque hémorragique/);
  assert.match(text, /ne pas appliquer une interdiction globale/);
  assert.doesNotMatch(text, /pas d'anticoagulant.*ni d'antiagrégant/i);
  assert.doesNotMatch(flashcard("fc-11").front, /jamais/i);
});

test("pulmonary embolism and pneumothorax have separate red flags", () => {
  assert.equal(fiche.redFlags.length, 6);
  assert.match(fiche.redFlags[2].action, /probabilité clinique d'EP/);
  assert.match(section("conduite").blocks[2].rows[2][0], /probabilité clinique élevée\/intermédiaire/);
  assert.match(fiche.redFlags[3].action, /pneumothorax/);
  assert.match(fiche.redFlags[3].action, /instabilité hémodynamique ou détresse respiratoire sévère/);
});

test("pneumothorax decompression threshold is not triggered by an isolated sign", () => {
  const text = section("etiologie").blocks[3].text;
  assert.match(text, /instabilité hémodynamique ou détresse respiratoire sévère/);
  assert.match(text, /Une asymétrie isolée ne suffit pas/);
  assert.ok(source("s11")?.url === "https://www.nice.org.uk/guidance/ng39");
  assert.match(flashcard("fc-07").back, /ne suffit pas à elle seule/);
});

test("TB symptoms and pleural signs have clinical sources distinct from the national strategy", () => {
  assert.ok(source("s12")?.url.includes("who.int/news-room/fact-sheets/detail/tuberculosis"));
  assert.ok(source("s13")?.citation.includes("Table 4.6"));
  assert.ok(source("s14")?.url.includes("9789240125421"));
  assert.match(section("synthese").blocks[3].text, /toux persistante/);
});

test("editorial update date is not presented as a medical validation", () => {
  assert.equal(fiche.updatedAt, "2026-12-26");
  assert.equal(fiche.reviewStatus, undefined);
  assert.equal(fiche.reviewedBy, undefined);
});

test("pulmonary embolism pathway cites the 2026 multisociety guideline and current D-dimer strategies", () => {
  const guideline = source("s15");
  assert.equal(guideline?.url, "https://www.ahajournals.org/doi/10.1161/CIR.0000000000001415");
  const etiology = section("etiologie");
  const management = section("conduite");
  assert.ok(etiology.sources.some((item) => item.id === "s15"));
  assert.ok(management.sources.some((item) => item.id === "s15"));
  const dDimers = etiology.blocks[2].rows.find((row) => row[1] === "D-dimères")?.[2] ?? "";
  assert.match(dDimers, /probabilité clinique/);
  assert.match(dDimers, /seuil ajusté à l'âge/);
  assert.match(dDimers, /stratégie YEARS/);
  assert.match(flashcard("fc-10").back, /âge × 10 µg\/L FEU/);
});
