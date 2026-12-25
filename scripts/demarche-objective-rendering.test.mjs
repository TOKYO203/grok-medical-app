import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const componentUrl = new URL("../src/components/demarche/fiche-view.tsx", import.meta.url);

test("FicheView renders the learning objective exactly once", async () => {
  const source = await readFile(componentUrl, "utf8");
  const objectiveOutputs = source.match(/\{content\.objective\}/g) ?? [];

  assert.equal(
    objectiveOutputs.length,
    1,
    "L'objectif pédagogique doit apparaître une seule fois dans la fiche, pas dans deux encadrés distincts.",
  );
});
