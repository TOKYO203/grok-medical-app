#!/usr/bin/env node
/**
 * Run a command with `.grok/app-env.json` merged into its environment.
 *
 * `dev`, `build` and `preview` all route through this wrapper, so the dev
 * server, the built bundle and the preview server can never disagree about
 * `VITE_AUTH_ENABLED` — a divergence that only shows up as a built-output
 * mismatch long after the fact. Anything that starts Vite directly bypasses it.
 *
 * Only `VITE_`-prefixed keys are honored: the file is a build flag carrier, not
 * a secret store, and only `VITE_` vars reach the browser anyway. A real
 * `process.env` entry always wins, so an explicit override still works.
 *
 * That precedence also means the file governs this workspace only. A deployed
 * build runs with the provider's project env, where the deployer sets
 * `VITE_AUTH_ENABLED` itself (today unconditionally "true"), so the deployed
 * flag is the platform's, not this file's.
 *
 * Vite picks the values up because `loadEnv` prefix-matches entries already in
 * `process.env`, which is why the merge has to happen before Vite starts.
 */
import { spawn } from "node:child_process";
import { readFileSync, realpathSync, existsSync } from "node:fs";
import { constants as osConstants } from "node:os";
import { basename, dirname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";

export const APP_ENV_REL_PATH = ".grok/app-env.json";

const VITE_PREFIX = "VITE_";

/**
 * Parse an app-env document, keeping only `VITE_`-prefixed string entries.
 * Anything unparseable is an empty environment — a workspace without the file
 * must behave exactly like today (auth on, no overrides).
 */
export function parseAppEnv(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return {};
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  const env = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (!key.startsWith(VITE_PREFIX)) continue;
    if (typeof value !== "string") continue;
    env[key] = value;
  }
  return env;
}

/** The app env recorded under `root`, or `{}` when the file is absent. */
export function readAppEnv(root) {
  try {
    return parseAppEnv(readFileSync(join(root, APP_ENV_REL_PATH), "utf8"));
  } catch {
    return {};
  }
}

/** File values under the process environment: an explicit override wins. */
export function mergeAppEnv(appEnv, processEnv) {
  return { ...appEnv, ...processEnv };
}

/**
 * Translate a child's `exit` `(code, signal)` into this process's exit status.
 *
 * Do not re-raise the signal with `process.kill(process.pid, signal)`: under
 * qemu-user (amd64 image builds on an arm host) a self-directed signal is
 * routinely delivered as SIGSEGV to the wrong process, which takes down the
 * test worker and fails the image build. `128 + signo` is what a shell reports
 * for a signal-killed command, so a cancelled `vite build` is still a failure.
 */
export function exitStatusFromChild(code, signal) {
  if (signal) {
    const signo = osConstants.signals[signal];
    return 128 + (typeof signo === "number" ? signo : 1);
  }
  return code ?? 1;
}

/** The workspace root (this file lives in `<root>/scripts/`). */
export function projectRoot() {
  return dirname(dirname(fileURLToPath(import.meta.url)));
}

/**
 * Whether `moduleUrl` is the script node was asked to run.
 *
 * Both sides are resolved through symlinks: node realpaths `import.meta.url`
 * but leaves `process.argv[1]` as typed, so comparing them raw makes a CLI
 * launched through a symlinked path (`/tmp` on macOS) a silent no-op.
 */
export function isMainModule(moduleUrl) {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === fileURLToPath(moduleUrl);
  } catch {
    return false;
  }
}

export function resolveCommand(cmd, { platform = process.platform, root = projectRoot() } = {}) {
  if (isAbsolute(cmd) || cmd.startsWith(".")) return cmd;
  const binDir = join(root, "node_modules", ".bin");
  if (platform === "win32") {
    for (const ext of [".cmd", ".exe", ".bat"]) {
      const candidate = join(binDir, `${cmd}${ext}`);
      if (existsSync(candidate)) return candidate;
    }
  }
  const local = join(binDir, cmd);
  return existsSync(local) ? local : cmd;
}

/**
 * Whether the environment marks a Cloudflare build (Pages or Worker).
 *
 * Must match the two other readers exactly: `stubCloudflare` in
 * `vite.config.ts` (truthiness of `CF_PAGES`, or `STUB_CLOUDFLARE=true`) and
 * `isCloudflare` in `scripts/assert-worker-stubs.mjs`. A production-path build
 * (Vercel/Netlify/local smoke) sets none of them.
 */
export function isCloudflareBuildEnv(env = {}) {
  const pages = env.CF_PAGES;
  const pagesSet =
    pages !== undefined && String(pages) !== "" && String(pages) !== "0" && String(pages) !== "false";
  return pagesSet || String(env.STUB_CLOUDFLARE) === "true" || String(env.CF_WORKER) === "true";
}

/**
 * Whether a Vite build must FORCE real auth (and therefore the real
 * `better-auth` bundle) instead of inheriting `.env.local`'s dev-only flag.
 *
 * A production-path artifact is what `postbuild:smoke` and the previews
 * execute: with `VITE_AUTH_ENABLED=false` the SSR auth stub replaces
 * `better-auth` at build time (`vite-plugin-auth-stub-ssr.mjs`), so
 * `/api/auth/get-session` answers an empty 404 baked into the bundle —
 * invisible until the smoke fails. The file's flag therefore governs
 * `dev`/`preview` only; an artifact build forces auth on, unless the operator
 * set the variable in the real environment (that always wins).
 *
 * A Cloudflare build (Pages, Worker, or the local `STUB_CLOUDFLARE=true`
 * simulation) keeps its own value: `vite.config.ts` decides the better-auth
 * aliases from `VITE_AUTH_ENABLED`, and `assert-worker-stubs.mjs` verifies the
 * same flag against the produced worker. Forcing `true` there would make the
 * artifact and the guard disagree — the exact ambiguity this rule must avoid.
 */
export function shouldForceAuthForBuild({ command, args = [], env = {}, operatorEnv = {} }) {
  const isVite = basename(command).startsWith("vite");
  const isBuild = isVite && args.includes("build");
  return isBuild && !isCloudflareBuildEnv(env) && operatorEnv.VITE_AUTH_ENABLED === undefined;
}

async function main(argv) {
  const [command, ...args] = argv;
  if (!command) {
    console.error("usage: node scripts/with-app-env.mjs <command> [args…]");
    process.exit(2);
  }
  // __LOAD_DOTENV__ — lit .env.local pour les server functions
  const fileEnv = (() => {
    try {
      const t = readFileSync(join(projectRoot(), '.env.local'), 'utf8');
      const o = {};
      for (const raw of t.split(/\r?\n/)) {
        const line = raw.trim();
        const eq = line.indexOf('=');
        if (eq < 1) continue;
        let v = line.slice(eq + 1).trim();
        const dq = String.fromCharCode(34);
        if (v.startsWith(dq) && v.endsWith(dq)) v = v.slice(1, -1);
        o[line.slice(0, eq).trim()] = v;
      }
      return o;
    } catch { return {}; }
  })();
  const appEnv = readAppEnv(projectRoot());
  const env = { ...fileEnv, ...appEnv, ...process.env };
  const resolved = resolveCommand(command);
  // __AUTH_FOR_ARTIFACTS__ — voir shouldForceAuthForBuild : le drapeau du
  // fichier ne doit pas produire un artefact dont l'auth est stubbée.
  if (shouldForceAuthForBuild({ command: resolved, args, env, operatorEnv: process.env })) {
    if (env.VITE_AUTH_ENABLED !== "true") {
      console.error(
        "[with-app-env] artifact build: VITE_AUTH_ENABLED forced to true (the SSR auth stub is dev-only)",
      );
    }
    env.VITE_AUTH_ENABLED = "true";
  }
  // __CATALOG_SYNC__ — resynchronise `public/data/**` depuis la source
  // `src/content/data/**` AVANT de démarrer Vite : la copie publique est un
  // dérivé servi à l'app (fetch("/data/…") dans src/content/catalog.ts) et un
  // retard sur la source affiche des chapitres « En préparation » en
  // production. Cf. scripts/sync-catalog-data.mjs. Limité aux commandes Vite :
  // la wrapper enveloppe aussi des commandes arbitraires (tests, scripts
  // node) qui ne doivent pas réécrire le check-out.
  if (basename(resolved).startsWith("vite")) {
    try {
      const { syncCatalogData } = await import("./sync-catalog-data.mjs");
      syncCatalogData({ log: console.error });
    } catch (err) {
      console.error("[with-app-env] catalog sync failed:", err?.message || err);
    }
  }
  const isWinBatch = process.platform === "win32" && /\.(cmd|bat)$/i.test(resolved);
  const child = isWinBatch
    ? spawn(process.env.ComSpec || "cmd.exe", ["/d", "/c", resolved, ...args], {
        stdio: "inherit",
        env,
      })
    : spawn(resolved, args, { stdio: "inherit", env });
  // The dev server is long-running and is stopped by signalling this wrapper.
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(signal, () => child.kill(signal));
  }
  child.on("error", (err) => {
    console.error(`[with-app-env] failed to run ${command}:`, err?.message || err);
    process.exit(127);
  });
  child.on("exit", (code, signal) => {
    process.exit(exitStatusFromChild(code, signal));
  });
}

if (isMainModule(import.meta.url)) {
  void main(process.argv.slice(2));
}
