import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const ROOT = join(fileURLToPath(import.meta.url), "..", "..");

test("unused raster specialty photos and their runtime mapping stay retired", () => {
  const imageFiles = readdirSync(join(ROOT, "public/nosographie"))
    .filter((name) => /\.(?:jpe?g|png|webp)$/i.test(name));
  assert.deepEqual(imageFiles, []);
  assert.equal(existsSync(join(ROOT, "src/lib/library/specialty-photo.ts")), false);
  assert.equal(existsSync(join(ROOT, "src/lib/library/specialty-photo.test.ts")), false);
  const packageJson = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  assert.equal(packageJson.scripts.test.includes("specialty-photo.test.ts"), false);
});
