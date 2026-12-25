import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const index = JSON.parse(
  readFileSync(new URL("../src/content/data/pathologies/_index.json", import.meta.url), "utf8"),
);

test("public pathology manifest describes the protected content delivery model", () => {
  assert.match(index.purpose, /Manifeste public/);
  assert.match(index.purpose, /private\\/content\\/pathologies\\//);
  assert.match(index.purpose, /\\/content\\/\\$type\\/\\$file/);
  assert.match(index.purpose, /jeton de contenu/);
  assert.doesNotMatch(index.purpose, /CDN|public\\/content\\/pathologies/);
});
