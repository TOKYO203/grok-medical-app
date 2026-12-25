import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const index = JSON.parse(
  readFileSync(new URL("../src/content/data/pathologies/_index.json", import.meta.url), "utf8"),
);

test("public pathology manifest describes the protected content delivery model", () => {
  assert.ok(index.purpose.includes("Manifeste public"));
  assert.ok(index.purpose.includes("private/content/pathologies/"));
  assert.ok(index.purpose.includes("/content/$type/$file"));
  assert.ok(index.purpose.includes("jeton de contenu"));
  assert.ok(!index.purpose.includes("CDN"));
  assert.ok(!index.purpose.includes("public/content/pathologies/"));
});
