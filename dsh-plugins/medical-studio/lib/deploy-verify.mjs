/**
 * Deployment verification for the Medical Hub.
 *
 * Closes the last mile of the delivery loop: after an autonomous merge, the Hub
 * must prove that the Cloudflare Worker deployed the merge commit and that the
 * production health endpoint is ready. Read-only: fixed `gh` argv, one fixed
 * HTTPS health endpoint from configuration, no shell, no user-supplied URL.
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const DEFAULT_PRODUCTION_URL = "https://optimus.carabin.workers.dev";
const MAX_WAIT_SECONDS = 180;
const POLL_MS = 10_000;
const GH_TIMEOUT_MS = 60_000;
const PROBE_TIMEOUT_MS = 15_000;
const RUN_FIELDS = "databaseId,headSha,status,conclusion,url,createdAt";

function parseJson(stdout) {
  const text = String(stdout ?? "").trim();
  if (text === "") return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function defaultRunGh(argv) {
  const { stdout } = await execFileAsync("gh", argv, {
    timeout: GH_TIMEOUT_MS,
    windowsHide: true,
    maxBuffer: 2 * 1024 * 1024,
  });
  return stdout;
}

function productionOrigin(raw) {
  let url;
  try {
    url = new URL(String(raw ?? "").trim());
  } catch {
    throw new Error("DEPLOY_URL_INVALID: productionUrl must be a valid HTTPS URL");
  }
  if (url.protocol !== "https:") throw new Error("DEPLOY_URL_INVALID: productionUrl must be HTTPS");
  if (url.username !== "" || url.password !== "") throw new Error("DEPLOY_URL_INVALID: credentials are not allowed");
  return url.origin;
}

export async function probeProductionHealth(origin, fetchImpl = globalThis.fetch) {
  const target = origin + "/api/health/checkout";
  try {
    const response = await fetchImpl(target, {
      redirect: "follow",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      headers: { accept: "application/json" },
    });
    const text = await response.text();
    let body = null;
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
    const ready = Boolean(body && body.ready === true);
    const databaseReachable = Boolean(body && body.database && body.database.reachable === true);
    return {
      ok: response.ok === true && ready && databaseReachable,
      status: response.status,
      ready,
      databaseReachable,
      checkedUrl: target,
    };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      ready: false,
      databaseReachable: false,
      checkedUrl: target,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Verify one deployment. `gh` output and `fetch` are injectable for the tests;
 * in production both default to the real commands.
 */
export async function verifyDeployment({
  sha = "",
  waitSeconds = 0,
  productionUrl = DEFAULT_PRODUCTION_URL,
  runGh = defaultRunGh,
  fetchImpl = globalThis.fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = Date.now,
} = {}) {
  const origin = productionOrigin(productionUrl);
  const needle = String(sha ?? "").trim().toLowerCase();
  if (needle !== "" && !/^[0-9a-f]{7,40}$/.test(needle)) {
    throw new Error("DEPLOY_SHA_INVALID: sha must be 7 to 40 hexadecimal characters");
  }

  const list = parseJson(await runGh([
    "run", "list",
    "--workflow", "deploy-worker.yml",
    "--limit", "20",
    "--json", RUN_FIELDS,
  ]));
  if (!Array.isArray(list)) {
    throw new Error("DEPLOY_GH_FAILED: gh run list returned no JSON array");
  }

  let run = needle === ""
    ? list[0]
    : list.find((candidate) => String(candidate && candidate.headSha || "").toLowerCase().startsWith(needle));
  if (!run) {
    return {
      status: "not-found",
      sha: needle,
      productionUrl: origin,
      checkedAt: new Date(now()).toISOString(),
      note: "No Deploy Worker run matches this commit yet; the merge may not have reached main.",
    };
  }

  const waitMs = Math.min(Math.max(Number(waitSeconds) || 0, 0), MAX_WAIT_SECONDS) * 1000;
  const deadline = now() + waitMs;
  while (run.status !== "completed" && now() < deadline) {
    await sleep(POLL_MS);
    const view = parseJson(await runGh([
      "run", "view", String(run.databaseId),
      "--json", RUN_FIELDS,
    ]));
    if (view) run = view;
  }

  const health = await probeProductionHealth(origin, fetchImpl);
  let status;
  if (run.status !== "completed") status = "pending";
  else if (run.conclusion !== "success") status = "failed";
  else if (!health.ok) status = "unhealthy";
  else status = "deployed";

  return {
    status,
    sha: run.headSha,
    run: {
      databaseId: run.databaseId,
      status: run.status,
      conclusion: run.conclusion,
      url: run.url,
      createdAt: run.createdAt,
    },
    health,
    productionUrl: origin,
    checkedAt: new Date(now()).toISOString(),
    note: status === "deployed"
      ? "The merge commit is deployed and the production health endpoint is ready."
      : status === "pending"
        ? "The Deploy Worker run is still in progress; call again with waitSeconds."
        : status === "failed"
          ? "The Deploy Worker run failed; the merge is not live."
          : "The run succeeded but production health is not ready; investigate before claiming delivery.",
  };
}
