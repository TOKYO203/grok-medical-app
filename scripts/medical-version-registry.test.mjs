import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const versionSource = readFileSync(
  new URL("../src/content/medical-version.ts", import.meta.url),
  "utf8",
);
const registry = JSON.parse(
  readFileSync(
    new URL("../src/content/data/editorial-registry.json", import.meta.url),
    "utf8",
  ),
);

test("medical content registry date matches the editorial registry source", () => {
  const match = versionSource.match(
    /MEDICAL_CONTENT_UPDATED_AT\s*=\s*["'](\d{4}-\d{2}-\d{2})["']/,
  );

  assert.ok(match, "MEDICAL_CONTENT_UPDATED_AT must be declared as an ISO date");
  assert.equal(match[1], registry.updated_at);
});
