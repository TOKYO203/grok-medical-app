import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

test("retired raster specialty assets and their unused mapping stay absent", () => {
  const rasterFiles = readdirSync(join(ROOT, "public/nosographie"))
    .filter((name) => /\.(?:jpe?g|png|webp)$/i.test(name));

  assert.deepEqual(rasterFiles, []);
  assert.equal(existsSync(join(ROOT, "src/lib/library/specialty-photo.ts")), false);
  assert.equal(existsSync(join(ROOT, "src/lib/library/specialty-photo.test.ts")), false);

  const packageJson = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  assert.equal(packageJson.scripts.test.includes("specialty-photo.test.ts"), false);
});
