/**
 * B1 — garde-fou du budget IA global.
 *
 * Le proxy IA est facturé au propriétaire et non authentifié : le quota par IP
 * ne suffit pas. Le budget global ne doit toutefois compter que les appels
 * réellement envoyés au fournisseur, après validation et consultation du cache.
 */
import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

test("consumeGlobalBudget est exporté par le limiteur", () => {
  const src = readFileSync("src/lib/security/rate-limit.server.ts", "utf8");
  assert.match(src, /export async function consumeGlobalBudget\(/);
  assert.match(src, /optimus:budget:\$\{scope\}:\$\{windowIndex\}/);
  assert.match(src, /DAY_MS = 24 \* 60 \* 60 \* 1000/);
});

test("ai-stream consomme le budget après quota IP et cache", () => {
  const src = readFileSync("src/routes/api.ai-stream.ts", "utf8");
  const budgetAt = src.indexOf("consumeGlobalBudget(");
  const ipAt = src.indexOf('rateLimitRequest(request, "ai-stream"');
  const cacheAt = src.indexOf("const cached = cacheGet(key)");
  const streamAt = src.indexOf("const stream = new ReadableStream");
  assert.ok(budgetAt > 0, "le handler doit appeler consumeGlobalBudget");
  assert.ok(ipAt > 0 && ipAt < budgetAt, "le quota IP doit précéder le budget global");
  assert.ok(cacheAt > 0 && cacheAt < budgetAt, "un cache hit ne doit pas consommer le budget global");
  assert.ok(streamAt > budgetAt, "le budget global doit rester avant tout appel provider");
  assert.match(src, /AI_DAILY_REQUEST_BUDGET/);
  assert.match(src, /status: 503/);
});

test("le plafond par défaut est borné et strictement positif", () => {
  const src = readFileSync("src/routes/api.ai-stream.ts", "utf8");
  const m = src.match(/process\.env\.AI_DAILY_REQUEST_BUDGET \?\? (\d+)/);
  assert.ok(m, "un défaut littéral doit être présent");
  const value = Number(m[1]);
  assert.ok(value > 0 && value <= 100_000, `défaut hors bornes : ${value}`);
});

test("la clé de cache distingue les températures", () => {
  const src = readFileSync("src/lib/ai/server-ai.server.ts", "utf8");
  assert.match(src, /input\.temperature \?\? 0\.3/);
});

test("le budget global échoue fermé en production si Upstash est indisponible", () => {
  const limiter = readFileSync("src/lib/security/rate-limit.server.ts", "utf8");
  const route = readFileSync("src/routes/api.ai-stream.ts", "utf8");
  assert.match(limiter, /process\.env\.NODE_ENV === "production"/);
  assert.match(limiter, /available: false/);
  assert.match(route, /budget\.available === false/);
  assert.match(route, /Service momentanément indisponible/);
});
