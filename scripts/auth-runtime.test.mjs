import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const [runtimeStatus, loginPage, authServer, dbSource, gateSession] = await Promise.all([
  read("../src/lib/auth/runtime-status.ts"),
  read("../src/routes/login.tsx"),
  read("../src/lib/auth/server.ts"),
  read("../src/lib/db.ts"),
  read("../src/lib/auth/gate-session.server.ts"),
]);

test("auth readiness only enables broker sign-in with credentials plus a public origin or sandbox preview", () => {
  assert.match(runtimeStatus, /GROK_AUTH_CLIENT_ID/);
  assert.match(runtimeStatus, /GROK_AUTH_CLIENT_SECRET/);
  assert.match(runtimeStatus, /\.grok-sandbox\.com/);
  assert.match(runtimeStatus, /BETTER_AUTH_URL/);
  assert.match(runtimeStatus, /VERCEL_BRANCH_URL/);
  assert.match(runtimeStatus, /VERCEL_URL/);
  assert.match(runtimeStatus, /CF_PAGES_URL/);
  assert.match(runtimeStatus, /missing-public-origin/);
  assert.match(runtimeStatus, /missing-deployment-config/);
  assert.match(runtimeStatus, /providers:\s*\[\]/);
});

test("Supabase-configured deployments are ready without the Better Auth broker", () => {
  // Production (Worker optimus-medical-prod) : Supabase est la source d'auth
  // (email/mot de passe). La sonde ne doit PAS exiger le broker GROK_AUTH_*.
  // Elle ne dépend que de la configuration PUBLIQUE : la clé service-role ne
  // doit jamais être requise pour déclarer l'auth prête (elle est réservée au
  // serveur et n'est pas dans le bundle navigateur).
  assert.match(runtimeStatus, /VITE_SUPABASE_URL/);
  assert.match(runtimeStatus, /SUPABASE_ANON_KEY/);
  assert.match(runtimeStatus, /evaluateSupabasePublicReadiness/);
  assert.match(runtimeStatus, /supabaseUrl && supabaseKey/);
  assert.match(runtimeStatus, /mode: "configured"/);
  assert.doesNotMatch(runtimeStatus, /SUPABASE_SERVICE_ROLE_KEY/);
});

test("Vercel and Cloudflare Pages deployments derive a HTTPS Better Auth origin only when a deployed broker client exists", () => {
  assert.match(authServer, /deployedBrokerClientConfigured/);
  assert.match(authServer, /VERCEL_BRANCH_URL/);
  assert.match(authServer, /VERCEL_PROJECT_PRODUCTION_URL/);
  assert.match(authServer, /vercelAutoBaseURL/);
  assert.match(authServer, /BETTER_AUTH_URL.*vercelAutoBaseURL/s);
  assert.match(authServer, /platformTrustedOrigins/);
  assert.match(authServer, /CF_PAGES_URL/);
  assert.match(authServer, /cloudflareAutoBaseURL/);
  assert.match(authServer, /vercelAutoBaseURL \?\? cloudflareAutoBaseURL/);
});

test("Better Auth rate limiting trusts only platform-owned or explicitly opted-in client IP headers", () => {
  assert.match(authServer, /authIpAddressHeaders/);
  assert.match(authServer, /env\("VERCEL"\) === "1"/);
  assert.match(authServer, /x-vercel-forwarded-for/);
  assert.match(authServer, /env\("NETLIFY"\) === "true"/);
  assert.match(authServer, /x-nf-client-connection-ip/);
  assert.match(authServer, /env\("CF_PAGES"\) === "1"/);
  assert.match(authServer, /cf-connecting-ip/);
  assert.match(authServer, /env\("TRUST_PROXY_HEADERS"\) === "true"/);
  assert.match(authServer, /\["x-forwarded-for"\]/);
  assert.match(authServer, /ipAddress:\s*\{\s*ipAddressHeaders:\s*authIpAddressHeaders\s*\}/);
});

test("authenticated PGLite previews include Better Auth schema without duplicating a copied root migration", () => {
  assert.match(dbSource, /import\.meta\.glob\("\/migrations\/auth\/\*\.sql"/);
  assert.match(dbSource, /process\.env\.VITE_AUTH_ENABLED !== "false"/);
  assert.match(dbSource, /rootNames = new Set/);
  assert.match(dbSource, /!rootNames\.has\(migrationBasename\(path\)\)/);
});

test("public auth readiness never returns OAuth credentials", () => {
  assert.doesNotMatch(runtimeStatus, /clientId:\s*env|clientSecret:\s*env/);
  assert.doesNotMatch(runtimeStatus, /PREVIEW_CLIENT_SECRET|PREVIEW_CLIENT_ID/);
});

test("login UI gates providers on server readiness and keeps a local fallback", () => {
  assert.match(loginPage, /getAuthRuntimeStatus/);
  assert.match(loginPage, /ready \?/);
  assert.match(loginPage, /Connexion cloud indisponible ici/);
  assert.match(loginPage, /Continuer sans compte/);
  assert.match(loginPage, /pb-32/);
  assert.doesNotMatch(loginPage, /Better Auth vérifié/);
  assert.doesNotMatch(loginPage, />Sign-in failed</);
});

test("Gate session bootstrap is HTTP-only and uses Better Auth cookie APIs", () => {
  assert.match(gateSession, /hooks:\s*\{/);
  assert.match(gateSession, /before:\s*\[/);
  assert.match(gateSession, /ctx\.path === "\/get-session"/);
  assert.match(gateSession, /Boolean\(ctx\.request\)/);
  assert.match(gateSession, /ctx\.setSignedCookie/);
  assert.match(gateSession, /ctx\.setCookie/);
  assert.doesNotMatch(gateSession, /@tanstack\/react-start\/server/);
  assert.doesNotMatch(gateSession, /context\.responseHeaders/);
});
