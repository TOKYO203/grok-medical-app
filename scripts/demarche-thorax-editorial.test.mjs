import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const contentUrl = new URL("../private/content/demarches/douleur-thoracique.json", import.meta.url);

test("chest pain introduction does not repeat the lethal-cause list or the navigation plan", async () => {
  const content = JSON.parse(await readFile(contentUrl, "utf8"));
  const introduction = content.sections.find((section) => section.id === "introduction");

  assert.ok(introduction, "La section d'introduction doit exister.");
  assert.equal(
    introduction.blocks.some((block) => block.title === "À éliminer d'emblée — les six causes létales"),
    false,
    "Les six causes sont déjà annoncées dans l'objectif et rappelées par les drapeaux rouges / moyens de révision.",
  );
  assert.equal(
    introduction.blocks.some((block) => block.text?.includes("Le plan suit toujours le même ordre")),
    false,
    "Le plan est déjà visible dans PlanStrip et PlanRail.",
  );
  assert.ok(
    introduction.blocks.some((block) => block.text === "La gravité passe avant l'étiologie quand la vie est en jeu."),
    "Le principe clinique non redondant doit être conservé.",
  );
  assert.equal(
    introduction.blocks.some((block) => block.type === "list" && block.items?.some((item) => item.startsWith("Fréquence :"))),
    false,
    "La liste fréquence/risque/bénéfice ne doit pas répéter l'enjeu déjà expliqué dans l'introduction.",
  );
  assert.equal(content.redFlags.length, 6, "Les drapeaux rouges cliniques doivent distinguer les six urgences ciblées.");
  assert.match(content.redFlags[2].action, /probabilité clinique d'EP/);
  assert.match(content.redFlags[3].action, /pneumothorax/);
});


test("chest pain sections cite only declared root sources", async () => {
  const content = JSON.parse(await readFile(contentUrl, "utf8"));
  const rootSourceIds = new Set(content.sources.map((source) => source.id));

  assert.equal(rootSourceIds.size, content.sources.length, "Les identifiants des sources racine doivent être uniques.");
  assert.ok(content.sources.length >= 1, "La bibliographie racine doit être présente.");

  for (const section of content.sections) {
    assert.ok(Array.isArray(section.sources) && section.sources.length > 0, `${section.id}: au moins une source de section est requise.`);
    for (const source of section.sources) {
      assert.ok(rootSourceIds.has(source.id), `${section.id}: source non déclarée à la racine (${source.id}).`);
      assert.ok(source.title?.trim(), `${section.id}/${source.id}: titre de source absent.`);
      assert.match(source.url ?? "", /^https:\/\//, `${section.id}/${source.id}: URL HTTPS attendue.`);
    }
  }
});
