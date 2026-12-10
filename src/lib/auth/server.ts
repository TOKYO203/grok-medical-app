/**
 * Self-hosted Better Auth for THIS app (server-only).
 *
 * Pre-wired for live preview + deploy — do not rewrite this file. To enable
 * local email/password, flip the flag in `./email-password` only (see auth skill).
 *
 * The app runs its own Better Auth at `/api/auth/*`, so the session cookie stays
 * on this app's own origin. Sign-in federates to the shared **Grok auth broker**
 * (`GROK_AUTH_ISSUER`) via the `genericOAuth` plugin — the broker brokers the
 * upstream sign-in methods (Google, X, …) and holds their shared secrets; this
 * app only holds its own client id/secret and names the upstream it wants via
 * each provider's `idp` hint.
 *
 * Tri-mode:
 *   - Deployed: the deployer injects a per-app `GROK_AUTH_*` + `DATABASE_URL`.
 *     `BETTER_AUTH_URL` remains the preferred explicit public origin; on Vercel,
 *     when it is absent, the server derives the preview/production origin from
 *     Vercel's system URL variables instead of falling back to localhost.
 *   - Sandbox live preview: the shared **preview client id** (`./preview`) is
 *     public, but its client SECRET is never committed. Sign-in then requires
 *     `GROK_AUTH_CLIENT_SECRET` in the environment; without it, federated auth
 *     stays off and fails closed (no published secret is ever used). Sessions
 *     and identities persist in the embedded PGLite DB (same DB as app data);
 *     the process restart wipes both. Live-preview iframe clients use a bearer
 *     token (partitioned cookies) — see `client.ts`.
 *   - Off (`VITE_AUTH_ENABLED=false`, the shipped default): no providers;
 *     `requireUserId` resolves a dev user with no database configured, and
 *     throws fail-closed once `DATABASE_URL` is set (see `verify.server.ts`).
 *
 * NEVER import this from client code — it pulls in `pg` + server-only Better Auth
 * internals. The client uses `@/lib/auth/client`; components read the user via
 * `@/lib/auth/use-current-user`; server functions get a verified id via
 * `@/lib/auth/middleware`.
 */
import { betterAuth } from "better-auth";
import { bearer, genericOAuth } from "better-auth/plugins";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import { getCookie } from "@tanstack/react-start/server";
import { randomBytes } from "node:crypto";
import { Pool } from "pg";
import { ensureDbReady, getPglite, getSql } from "../db";
import { emailAndPasswordEnabled } from "./email-password";
import { GATE_PROVIDER_ID, gateIdentitySessions } from "./gate-session.server";
import { GROK_PROVIDERS } from "./providers";
import { pgliteDialect, sqlClientDialect } from "./pglite-dialect";
import {
  GROK_ISSUER_DEFAULT,
  PREVIEW_ALLOWED_HOSTS,
  PREVIEW_CLIENT_ID,
} from "./preview";


/**
 * Preview secret must outlive module reloads: PGLite (and its session rows) is
 * stored on `globalThis`, so an HMR re-eval of this file must NOT mint a new
 * signing secret or every existing session becomes invalid mid-dev. Process
 * restart clears both the secret and PGLite together.
 */
const globalAuthRef = globalThis as typeof globalThis & {
  __grokAuthPreviewSecret__?: string;
};

// ⚠️ Cloudflare Workers interdit la génération de valeurs aléatoires au
// chargement du module (global scope). On génère donc le secret lazy, à la
// première utilisation réelle.
function getPreviewSecret(): string {
  if (!globalAuthRef.__grokAuthPreviewSecret__) {
    globalAuthRef.__grokAuthPreviewSecret__ = randomBytes(32).toString("hex");
  }
  return globalAuthRef.__grokAuthPreviewSecret__;
}

/** Read an env var, treating empty/whitespace as unset. */
const env = (key: string): string | undefined => {
  const value = process.env[key]?.trim();
  return value ? value : undefined;
};

function httpsOrigin(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    return new URL(candidate).origin;
  } catch {
    return undefined;
  }
}

// Explicit off-switch. The deployer sets `VITE_AUTH_ENABLED=true` when it
// provisions auth; set it to "false" to force auth off everywhere (dev user).
const authDisabled = env("VITE_AUTH_ENABLED") === "false";

// Broker federation creds: the deployer injects a per-app client when deployed.
// The shared preview CLIENT ID is public and can stand in for the id, but the
// SECRET is only ever read from the environment — there is deliberately NO
// hard-coded secret fallback. Without `GROK_AUTH_CLIENT_SECRET`, `authConfigured`
// is false: federated sign-in is simply not offered, and `requireUserId` fails
// closed instead of authenticating with a secret published in the bundle.
const grokIssuer = env("GROK_AUTH_ISSUER") ?? GROK_ISSUER_DEFAULT;
const injectedGrokClientId = env("GROK_AUTH_CLIENT_ID");
const injectedGrokClientSecret = env("GROK_AUTH_CLIENT_SECRET");
export const deployedBrokerClientConfigured = Boolean(
  injectedGrokClientId && injectedGrokClientSecret,
);
const grokClientId = injectedGrokClientId ?? PREVIEW_CLIENT_ID;
const grokClientSecret = injectedGrokClientSecret;

/** True when federated sign-in is active (real auth is enforced). */
export const authConfigured =
  !authDisabled && Boolean(grokClientId && grokClientSecret);

// This app's own Better Auth origin. BETTER_AUTH_URL is authoritative when set.
// For a Vercel deploy that has its own broker credentials, derive a safe public
// origin from system-provided URLs so a preview never silently falls back to
// http://localhost:8080 and emits a broken OAuth redirect_uri.
const vercelEnvironment = env("VERCEL_ENV");
const vercelAutoBaseURL = deployedBrokerClientConfigured
  ? httpsOrigin(
      vercelEnvironment === "production"
        ? env("VERCEL_PROJECT_PRODUCTION_URL") ?? env("VERCEL_URL")
        : env("VERCEL_BRANCH_URL") ?? env("VERCEL_URL"),
    )
  : undefined;
// Cloudflare Pages exposes the deployment origin via `CF_PAGES_URL` and marks
// its environment with `CF_PAGES=1`: derive the base URL the same way as on
// Vercel when a deployed broker client is configured.
const cloudflareAutoBaseURL = deployedBrokerClientConfigured
  ? httpsOrigin(env("CF_PAGES_URL"))
  : undefined;
const explicitBaseURL = env("BETTER_AUTH_URL") ?? vercelAutoBaseURL ?? cloudflareAutoBaseURL;

// Explicit `string[]` (not a readonly tuple) — Better Auth's DynamicBaseURLConfig
// requires a mutable `allowedHosts: string[]`.
const previewAllowedHosts: string[] = [...PREVIEW_ALLOWED_HOSTS];
// Local `npm run dev` (port 8080 contract). Browsers may send Origin as any of
// these for the same server — trusting only `localhost` rejects `127.0.0.1` and
// breaks email/password with "Invalid origin".
const LOCAL_DEV_ORIGINS: string[] = [
  "http://localhost:8080",
  "http://127.0.0.1:8080",
  "http://[::1]:8080",
];
const baseURL = explicitBaseURL ?? {
  // Include loopback hosts so dynamic baseURL resolves for local email/password
  // (not only the preview wildcard).
  allowedHosts: [...previewAllowedHosts, "localhost", "127.0.0.1", "[::1]"],
  // `auto` → trust both http:// and https:// expansions of allowedHosts
  // (preview is https; local dev is http).
  protocol: "auto" as const,
  fallback: "http://localhost:8080",
};

const platformTrustedOrigins = [
  httpsOrigin(env("CF_PAGES_URL")),
  httpsOrigin(env("VERCEL_BRANCH_URL")),
  httpsOrigin(env("VERCEL_URL")),
  httpsOrigin(env("VERCEL_PROJECT_PRODUCTION_URL")),
].filter((value): value is string => Boolean(value));

// Origins Better Auth accepts on credentialed POSTs (sign-up/sign-in, etc.).
// Missing entries here surface as FORBIDDEN "Invalid origin".
const trustedOrigins: string[] = explicitBaseURL
  ? Array.from(new Set([explicitBaseURL, ...platformTrustedOrigins, ...LOCAL_DEV_ORIGINS]))
  : [
      // Host wildcards (matched against Origin's host)
      ...previewAllowedHosts,
      // Full-origin wildcards (matched against Origin)
      ...previewAllowedHosts.flatMap((host) => [`https://${host}`, `http://${host}`]),
      ...LOCAL_DEV_ORIGINS,
    ];

const databaseUrl = env("DATABASE_URL");

// Never trust a generic forwarding header merely because it is present. Vercel,
// Netlify and Cloudflare Pages own the provider-specific headers below on their
// platforms. Other
// reverse proxies must explicitly opt in after stripping client-supplied values.
// An empty list intentionally fails closed in unknown production environments:
// Better Auth will warn and use its shared fallback bucket instead of accepting
// a spoofable x-forwarded-for value.
const authIpAddressHeaders: string[] =
  env("VERCEL") === "1"
    ? ["x-vercel-forwarded-for"]
    : env("NETLIFY") === "true"
      ? ["x-nf-client-connection-ip"]
      : env("CF_PAGES") === "1"
        ? ["cf-connecting-ip"]
        : env("TRUST_PROXY_HEADERS") === "true"
          ? ["x-forwarded-for"]
          : [];

// Static broker OAuth endpoints (skip OIDC discovery on every sign-in / callback).
// Discovery would cost an extra network hop to the broker before the popup can
// even redirect to Google/X — the live-preview popup felt stuck on the app for
// that whole round-trip. These paths match the broker's discovery document.
const issuerBase = grokIssuer.replace(/\/+$/, "");
const grokAuthorizationUrl = `${issuerBase}/api/auth/oauth2/authorize`;
const grokTokenUrl = `${issuerBase}/api/auth/oauth2/token`;
const grokUserInfoUrl = `${issuerBase}/api/auth/oauth2/userinfo`;

// Real Postgres when `DATABASE_URL` is set (deployed apps), else the app's
// embedded PGLite (preview) via a Kysely dialect — so Better Auth persists to the
// SAME DB as app data, including email/password users. Both use the Better Auth
// schema from `migrations/auth/0001_auth.sql`, copied into `migrations/` when
// the app turns sign-in on.
//
// ⚠️ Cloudflare Workers : `pg` (node-postgres) exige `net.Socket`, absent de
// workerd — le module y est aliasé sur un stub qui lève à la première connexion
// ("[pg-stub] … not available on Cloudflare Pages"). Better Auth doit donc
// passer par le MÊME driver que les données applicatives (`postgres`/porsager,
// via `cloudflare:sockets`, cf. `getSql()`) dès qu'on tourne sur workerd ; les
// runtimes Node (Vercel/Netlify, dev local, smoke CI) gardent `pg`.
const onWorkerd =
  typeof (globalThis as { WebSocketPair?: unknown }).WebSocketPair !== "undefined";

const database = databaseUrl
  ? onWorkerd
    ? {
        dialect: sqlClientDialect(async () => {
          const sql = await getSql();
          return {
            query: async <T = Record<string, unknown>>(
              text: string,
              params: unknown[] = [],
            ) => ({ rows: await sql.query<T>(text, params) }),
          };
        }),
        type: "postgres" as const,
      }
    : new Pool({ connectionString: databaseUrl })
  : { dialect: pgliteDialect(() => getPglite()), type: "postgres" as const };

/** Session token cookie name — also read by the live-preview popup completion page. */
export const SESSION_TOKEN_COOKIE = "__Host-grok-auth.session_token";

// Built separately so the `betterAuth({...})` call stays easy to edit without
// breaking brackets (models often trip on the conditional plugin spread).
const grokOAuthPlugin = authConfigured
  ? genericOAuth({
      config: GROK_PROVIDERS.map(({ providerId, idp }) => ({
        providerId,
        clientId: grokClientId as string,
        clientSecret: grokClientSecret as string,
        // Prefer static endpoints over `discoveryUrl` so initiating (and
        // completing) OAuth does not wait on a broker discovery fetch.
        authorizationUrl: grokAuthorizationUrl,
        tokenUrl: grokTokenUrl,
        userInfoUrl: grokUserInfoUrl,
        scopes: ["openid", "profile", "email"],
        // `prompt: "login"` forces the broker to re-authenticate against the
        // upstream on every sign-in instead of silently reusing an existing
        // broker session. Combined with the broker sending Google
        // `prompt=select_account`, the user always gets the account chooser
        // and can pick (or switch) which account to sign in with.
        authorizationUrlParams: { idp, prompt: "login" },
      })),
    })
  : null;

function createAuth() {
  // Fail closed, explicitement : sans secret d'environnement, on ne signe rien.
  if (!authDisabled && !grokClientSecret) {
    console.error(
      "[auth] GROK_AUTH_CLIENT_SECRET absent — connexion fédérée désactivée (fail closed). " +
        "Aucun secret de repli n'est embarqué dans le code : renseignez la variable " +
        "d'environnement du client broker pour activer la connexion.",
    );
  }
  return betterAuth({
  baseURL,
  // Deployed apps inject BETTER_AUTH_SECRET. Preview: process-stable secret on
  // globalThis so HMR doesn't invalidate PGLite-backed sessions (see above).
  secret: env("BETTER_AUTH_SECRET") ?? getPreviewSecret(),
  database,

  // CSRF / origin check for credentialed auth POSTs (email sign-up/sign-in, …).
  // See `trustedOrigins` construction above — must cover live preview hosts AND
  // local loopback variants, or clients get "Invalid origin".
  trustedOrigins,

  // Encrypt broker-issued OAuth tokens at rest, and treat the broker's upstreams
  // as trusted first-party identities. The broker owns identity and X emails are
  // synthetic/unverified, so WITHOUT this a login can fail with
  // `account_not_linked` (Better Auth refuses to attach an untrusted, unverified
  // identity to an existing user). Google and X carry DISTINCT emails, so this
  // never merges them into one user — they stay separate identities.
  account: {
    encryptOAuthTokens: true,
    accountLinking: {
      enabled: true,
      trustedProviders: [
        ...GROK_PROVIDERS.map((p) => p.providerId),
        GATE_PROVIDER_ID,
      ],
      // X's synthetic email is never "verified", so don't gate linking on the
      // local user's email-verified state.
      requireLocalEmailVerified: false,
    },
  },

  // Cache the session in the short-lived signed `session_data` cookie so reads
  // (incl. the client's `/get-session`) skip the DB — this shrinks the "loading"
  // window and reduces auth flicker. See the `auth` skill for the full
  // flicker-prevention guidance (gate on `isPending`; SSR the session).
  session: { cookieCache: { enabled: true, maxAge: 300 } },

  // Local email/password — toggled only via `./email-password` (not a plugin).
  ...(emailAndPasswordEnabled ? { emailAndPassword: { enabled: true } } : {}),

  // `__Host-` prefixed cookies: the browser REFUSES any same-named cookie that
  // carries a `Domain` attribute, so a sibling `*.grok.me` app cannot "toss" a
  // `Domain=.grok.me` session cookie onto this app. `__Host-` requires Secure +
  // Path=/ + no Domain; Better Auth otherwise uses `__Secure-` (which permits
  // Domain), so we drop its auto prefix (`useSecureCookies: false`) and set
  // Secure + the names ourselves. (Browsers allow Secure cookies on
  // `http://localhost`, so local dev still works.)
  advanced: {
    ipAddress: { ipAddressHeaders: authIpAddressHeaders },
    useSecureCookies: false,
    defaultCookieAttributes: { secure: true, sameSite: "lax", path: "/" },
    cookies: {
      session_token: { name: SESSION_TOKEN_COOKIE },
      session_data: { name: "__Host-grok-auth.session_data" },
      account_data: { name: "__Host-grok-auth.account_data" },
      dont_remember: { name: "__Host-grok-auth.dont_remember" },
    },
  },

  plugins: [
    gateIdentitySessions(),

    // One genericOAuth provider per upstream (when auth is on), all federating
    // to the broker with the SAME client and differing only by the `idp` hint.
    ...(grokOAuthPlugin ? [grokOAuthPlugin] : []),

    // Accept `Authorization: Bearer <session-token>` as an alternative to the
    // cookie. Needed for the LIVE PREVIEW: the app runs in an embedded iframe
    // where cookies are partitioned, so after popup sign-in it authenticates with
    // a bearer token instead (see `client.ts` / the `auth` skill). The hook only
    // fires when an Authorization header is present, so the cookie path
    // (deployed apps) is unaffected.
    bearer(),

    // Bridges Better Auth's Set-Cookie into TanStack Start responses. MUST be
    // last so it runs after every other plugin's hooks.
    tanstackStartCookies(),
  ],
  });
}

let _auth: ReturnType<typeof createAuth> | null = null;

/**
 * Lazy Better Auth singleton.
 * DOIT être appelé uniquement depuis un handler de requête / server-fn.
 * Appeler betterAuth() au top-level déclenche sur Cloudflare Workers
 * "Disallowed operation called within global scope" (I/O + crypto à l'init).
 */
export function getAuth() {
  if (_auth) return _auth;
  void ensureDbReady();
  _auth = createAuth();
  return _auth;
}

export function __resetAuthForTests(): void {
  _auth = null;
}

export function readSessionToken(): string | null {
  return getCookie(SESSION_TOKEN_COOKIE) ?? null;
}

// Re-exported for convenience; the array lives in the dependency-free
// `providers.ts` so the client can import it too.
export { GROK_PROVIDERS } from "./providers";
