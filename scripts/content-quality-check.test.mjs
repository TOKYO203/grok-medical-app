import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const checker = fileURLToPath(new URL("./content-quality-check.mjs", import.meta.url));
const repositoryRoot = fileURLToPath(new URL("..", import.meta.url));

async function runChecker(fixtures) {
  const root = await mkdtemp(join(tmpdir(), "optimus-content-quality-"));
  try {
    for (const [relativePath, value] of Object.entries(fixtures)) {
      const target = join(root, relativePath);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, JSON.stringify(value, null, 2), "utf8");
    }
    return spawnSync(process.execPath, [checker], {
      cwd: root,
      encoding: "utf8",
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

for (const kind of ["pathology", "sign"]) {
  test(`source check applies to canonical ${kind} fiches`, async () => {
    const result = await runChecker({
      [`private/content/${kind === "pathology" ? "pathologies" : "signes"}/fixture.json`]: {
        schemaVersion: 1,
        kind,
        slug: "fixture",
        title: "Fiche test",
        reviewStatus: "pending-medical-review",
      },
    });

    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stdout, /Aucune source déclarée/);
  });
}

test("canonical fiche with at least one source passes the source-presence check", async () => {
  const result = await runChecker({
    "private/content/pathologies/fixture.json": {
      schemaVersion: 1,
      kind: "pathology",
      slug: "fixture",
      title: "Fiche test",
      reviewStatus: "pending-medical-review",
      sources: [{ title: "Source de test", url: "https://example.org/reference" }],
    },
  });

  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /Aucune erreur bloquante/);
});

test("non-fiche JSON is not treated as a canonical medical fiche", async () => {
  const result = await runChecker({
    "private/content/pathologies/catalogue.json": {
      schemaVersion: 1,
      entries: [],
    },
  });

  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test("the current canonical medical corpus passes the content quality gate", () => {
  const result = spawnSync(process.execPath, [checker], {
    cwd: repositoryRoot,
    encoding: "utf8",
    timeout: 60_000,
  });
  assert.equal(result.error, undefined, result.error?.message);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /Aucune erreur bloquante/);
});
