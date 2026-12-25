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
  assert.equal(content.redFlags.length, 5, "Les drapeaux rouges cliniques ne doivent pas être supprimés.");
});
