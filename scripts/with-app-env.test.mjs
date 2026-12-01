import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import {
  APP_ENV_REL_PATH,
  mergeAppEnv,
  parseAppEnv,
  projectRoot,
  readAppEnv,
  resolveCommand,
  shouldForceAuthForBuild,
} from "./with-app-env.mjs";

const execFileAsync = promisify(execFile);
const WRAPPER = join(projectRoot(), "scripts/with-app-env.mjs");
const PRINT_FLAG = "process.stdout.write(String(process.env.VITE_AUTH_ENABLED));";

/**
 * Le wrapper fusionne, dans l'ordre : `.env.local` → `.grok/app-env.json` → `process.env`
 * (une entrée de `process.env` gagne). On modélise exactement cet ordre pour prédire la
 * valeur vue par la commande enveloppée, sans dépendre de l'environnement ambiant
 * (un `.env.local` local ne doit pas faire échouer le test en CI, et inversement).
 */
function readDotEnvLocal(root) {
  try {
    const env = {};
    for (const raw of readFileSync(join(root, ".env.local"), "utf8").split(/\r?\n/)) {
      const line = raw.trim();
      const eq = line.indexOf("=");
      if (eq < 1) continue;
      let value = line.slice(eq + 1).trim();
      const quote = String.fromCharCode(34);
      if (value.startsWith(quote) && value.endsWith(quote)) value = value.slice(1, -1);
      env[line.slice(0, eq).trim()] = value;
    }
    return env;
  } catch {
    return {};
  }
}

function expectedAppEnv(key) {
  return {
    ...readDotEnvLocal(projectRoot()),
    ...readAppEnv(projectRoot()),
    ...process.env,
  }[key];
}

const PROJECT_AUTH_FLAG = String(expectedAppEnv("VITE_AUTH_ENABLED"));

function makeWorkspace(appEnvJson) {
  const root = mkdtempSync(join(tmpdir(), "app-env-"));
  if (appEnvJson !== undefined) {
    mkdirSync(join(root, ".grok"), { recursive: true });
    writeFileSync(join(root, APP_ENV_REL_PATH), appEnvJson);
  }
  return root;
}

test("keeps VITE_-prefixed string entries", () => {
  assert.deepEqual(parseAppEnv('{"VITE_AUTH_ENABLED":"false"}'), {
    VITE_AUTH_ENABLED: "false",
  });
});

test("drops non-VITE keys, non-string values and malformed documents", () => {
  assert.deepEqual(parseAppEnv('{"DATABASE_URL":"postgres://x","VITE_N":1,"VITE_OK":"y"}'), {
    VITE_OK: "y",
  });
  assert.deepEqual(parseAppEnv("not json"), {});
  assert.deepEqual(parseAppEnv('["VITE_AUTH_ENABLED"]'), {});
  assert.deepEqual(parseAppEnv("null"), {});
});

test("a missing app-env.json is a clean no-op", () => {
  assert.deepEqual(readAppEnv(makeWorkspace()), {});
});

test("reads the app env from a workspace", () => {
  const root = makeWorkspace('{"VITE_AUTH_ENABLED":"false"}');
  assert.deepEqual(readAppEnv(root), { VITE_AUTH_ENABLED: "false" });
});

test("an explicit process-env override wins over the file", () => {
  const merged = mergeAppEnv(
    { VITE_AUTH_ENABLED: "false" },
    { VITE_AUTH_ENABLED: "true", PATH: "/usr/bin" },
  );
  assert.equal(merged.VITE_AUTH_ENABLED, "true");
  assert.equal(merged.PATH, "/usr/bin");
});

test("a repository checkout without workspace app-env keeps the default", () => {
  assert.deepEqual(readAppEnv(projectRoot()), {});
});

test("vite loadEnv resolves the wrapped value", () => {
  // What `import.meta.env.VITE_AUTH_ENABLED` becomes: loadEnv prefix-matches
  // process.env, so the wrapper's merge has to land before Vite starts.
  // Do not `import { loadEnv } from "vite"` here — Vite 8 loads rolldown
  // native bindings that SIGSEGV the test worker under qemu-user.
  const root = makeWorkspace('{"VITE_AUTH_ENABLED":"false"}');
  const merged = mergeAppEnv(readAppEnv(root), { PATH: "/usr/bin" });
  assert.equal(merged.VITE_AUTH_ENABLED, "false");
});

test("the wrapped command runs with the app env applied", async () => {
  const { stdout } = await execFileAsync(process.execPath, [
    WRAPPER,
    process.execPath,
    "-e",
    PRINT_FLAG,
  ]);
  assert.equal(stdout, PROJECT_AUTH_FLAG);
});

test("the wrapped command sees an explicit override, not the file value", async () => {
  const { stdout } = await execFileAsync(
    process.execPath,
    [WRAPPER, process.execPath, "-e", PRINT_FLAG],
    { env: { ...process.env, VITE_AUTH_ENABLED: "true" } },
  );
  assert.equal(stdout, "true");
});

test("the wrapper propagates the command's exit code", async () => {
  await assert.rejects(
    execFileAsync(process.execPath, [WRAPPER, process.execPath, "-e", "process.exit(3)"]),
    (err) => err.code === 3,
  );
});

test("a signal-killed command is never reported as success", async () => {
  // The wrapper's own SIGTERM handler must not swallow the re-raised signal:
  // a cancelled build reporting exit 0 is a silently passing gate.
  await assert.rejects(
    execFileAsync(process.execPath, [
      WRAPPER,
      process.execPath,
      "-e",
      "process.kill(process.pid, 'SIGTERM');setTimeout(() => {}, 1000);",
    ]),
    (err) => err.signal === "SIGTERM" || err.code !== 0,
  );
});

test("the CLI still runs when invoked through a symlinked path", async () => {
  // node realpaths import.meta.url but not process.argv[1], so a raw comparison
  // turns the wrapper into a no-op that exits 0 without starting anything.
  const link = join(mkdtempSync(join(tmpdir(), "app-env-link-")), "scripts");
  symlinkSync(join(projectRoot(), "scripts"), link);
  const { stdout } = await execFileAsync(process.execPath, [
    join(link, "with-app-env.mjs"),
    process.execPath,
    "-e",
    PRINT_FLAG,
  ]);
  assert.equal(stdout, PROJECT_AUTH_FLAG);
});

test("resolveCommand prefers .cmd over the POSIX shim on win32", () => {
  const root = makeWorkspace();
  const binDir = join(root, "node_modules", ".bin");
  mkdirSync(binDir, { recursive: true });
  writeFileSync(join(binDir, "vite"), "#!/bin/sh\n");
  writeFileSync(join(binDir, "vite.cmd"), "@echo off\r\n");

  assert.equal(resolveCommand("vite", { platform: "win32", root }), join(binDir, "vite.cmd"));
  assert.equal(resolveCommand("vite", { platform: "linux", root }), join(binDir, "vite"));
});

test("an artifact build forces auth on even when .env.local disables it", () => {
  // Regression: `.env.local` carries VITE_AUTH_ENABLED=false for dev; the built
  // artifact then stubs better-auth and /api/auth/get-session 404s in the smoke.
  assert.equal(
    shouldForceAuthForBuild({
      command: join("node_modules", ".bin", "vite"),
      args: ["build"],
      env: { VITE_AUTH_ENABLED: "false" },
      operatorEnv: {},
    }),
    true,
  );
});

test("an explicit operator flag always wins over the build rule", () => {
  assert.equal(
    shouldForceAuthForBuild({
      command: "vite",
      args: ["build"],
      env: { VITE_AUTH_ENABLED: "false" },
      operatorEnv: { VITE_AUTH_ENABLED: "false" },
    }),
    false,
  );
});

test("dev and preview never get the build rule", () => {
  for (const args of [["dev"], ["preview"], []]) {
    assert.equal(
      shouldForceAuthForBuild({ command: "vite", args, env: {}, operatorEnv: {} }),
      false,
      `vite ${args.join(" ")} must not force auth`,
    );
  }
  assert.equal(
    shouldForceAuthForBuild({ command: "node", args: ["build"], env: {}, operatorEnv: {} }),
    false,
    "a non-Vite command must not be affected",
  );
});

test("Cloudflare builds keep their own auth setting", () => {
  // Aligné sur vite.config.ts (`stubCloudflare`) et assert-worker-stubs.mjs :
  // tout marqueur Cloudflare désactive la règle d'auth d'artefact, sinon
  // l'artefact et la garde qui le vérifie se contrediraient (R3).
  const cloudflareEnvs = [
    { CF_PAGES: "1" },
    { CF_PAGES: "true" },
    { CF_WORKER: "true" },
    { STUB_CLOUDFLARE: "true" },
  ];
  for (const env of cloudflareEnvs) {
    assert.equal(
      shouldForceAuthForBuild({ command: "vite", args: ["build"], env, operatorEnv: {} }),
      false,
      `${JSON.stringify(env)} est un build Cloudflare : l'auth ne doit pas être forcée`,
    );
  }
});

test("les marqueurs Cloudflare vides ou désactivés ne bloquent pas la règle", () => {
  // CF_PAGES="0"/"" et STUB_CLOUDFLARE="false" ne sont pas des builds CF :
  // vite.config.ts les considère comme absents, la règle d'auth doit faire de même.
  for (const env of [{ CF_PAGES: "" }, { CF_PAGES: "0" }, { STUB_CLOUDFLARE: "false" }, {}]) {
    assert.equal(
      shouldForceAuthForBuild({ command: "vite", args: ["build"], env, operatorEnv: {} }),
      true,
      `${JSON.stringify(env)} n'est pas un build Cloudflare : l'auth doit être forcée`,
    );
  }
});
