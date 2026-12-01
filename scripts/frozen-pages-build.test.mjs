#!/usr/bin/env node
/**
 * Garde-fou R3 : `build:cloudflare` ne doit plus jamais être un build
 * ambigu. Cloudflare Pages est gelé ; le nom est un refus explicite, le
 * chemin de production est `build:prod-path`, et la CI bloque sur ce dernier.
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { MESSAGE } from "./refuse-frozen-pages-build.mjs";

const execFileAsync = promisify(execFile);
const ROOT = join(import.meta.dirname, "..");

const packageJson = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const scripts = packageJson.scripts;

test("build:cloudflare est un refus, pas un build", () => {
  assert.equal(
    scripts["build:cloudflare"],
    "node scripts/refuse-frozen-pages-build.mjs",
    "build:cloudflare doit pointer sur le garde-fou, jamais sur vite build",
  );
  for (const [name, command] of Object.entries(scripts)) {
    if (name === "build:cloudflare") continue;
    if (!name.startsWith("build")) continue;
    assert.ok(
      !(command.includes("vite build") && /cloudflare/i.test(name) && name !== "build:cloudflare"),
      `${name} ne doit pas se réclamer de Cloudflare tout en construisant le chemin Vercel`,
    );
  }
});

test("build:prod-path reprend exactement l'ancien chemin de production", () => {
  const command = scripts["build:prod-path"];
  assert.equal(typeof command, "string", "build:prod-path doit exister");
  assert.match(command, /with-app-env\.mjs vite build/);
  assert.match(command, /postbuild:content/);
  assert.match(command, /postbuild:cfstubs/);
  assert.match(command, /postbuild:cloud/);
});

test("la CI bloquante lance build:prod-path, plus build:cloudflare", () => {
  const ci = readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8");
  assert.match(ci, /npm run build:prod-path/);
  assert.ok(!ci.includes("npm run build:cloudflare"), "la CI ne doit plus invoquer le nom gelé");
});

test("le garde-fou échoue en expliquant le mode correct", async () => {
  await assert.rejects(
    execFileAsync(process.execPath, [join(ROOT, "scripts/refuse-frozen-pages-build.mjs")]),
    (error) => {
      assert.equal(error.code, 1, "le garde-fou doit sortir en erreur");
      const output = `${error.stdout ?? ""}${error.stderr ?? ""}`;
      assert.match(output, /gelé/);
      assert.match(output, /build:prod-path/);
      assert.match(output, /build:worker/);
      return true;
    },
  );
});

test("le message nomme les trois issues et la migration inverse", () => {
  for (const fragment of ["build:prod-path", "build:worker", "Pages", "gelé", "migration inverse"]) {
    assert.ok(MESSAGE.includes(fragment), `message sans « ${fragment} »`);
  }
});
