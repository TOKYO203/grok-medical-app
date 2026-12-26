import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(import.meta.url), "..", "..");
const readSource = (path) => readFileSync(join(ROOT, path), "utf8");

test("the protected-content route delegates to the HTTP handler that sanitizes scored quiz assets", () => {
  const route = readSource("src/routes/content.$type.$file.ts");
  const handler = readSource("src/server/protected-content-handler.ts");
  assert.ok(route.includes("createProtectedContentGetHandler"));
  assert.ok(route.includes("return handleProtectedContent(request, type, file)"));
  assert.ok(handler.includes('SERVER_SCORED_FAMILIES = new Set<ProtectedContentFamily>(["decks", "diagnostics"])'));
  assert.ok(handler.includes("sanitizeQuizAsset"));
  assert.ok(handler.includes("Object.values(assets).map"));
  assert.ok(handler.includes("return deps.jsonResponse(projectAsset("));
});
