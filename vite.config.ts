
// Injecte les variables sans préfixe VITE_ dans process.env (server-only).
// Vite ne le fait pas par défaut pour éviter les fuites côté client.
function withServerEnv(config: any) {
  return async (env: any) => {
    const loaded = loadEnv(env.mode, process.cwd(), "");
    for (const [k, v] of Object.entries(loaded)) {
      if (!k.startsWith("VITE_")) process.env[k] = v as string;
    }
    const resolved = typeof config === "function" ? await config(env) : config;
    return resolved;
  };
}

import { readdirSync } from "node:fs";
import { join, resolve as resolvePath } from "node:path";
import type { Plugin } from "vite";
import { defineConfig, loadEnv } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { nitro } from "nitro/vite";
// @ts-expect-error JS plugin alongside the TS vite config
// @ts-expect-error JS plugin
import authStubSsr from "./scripts/vite-plugin-auth-stub-ssr.mjs";
import { grokPwaPlugin } from "./scripts/grok-pwa-plugin.mjs";
// @ts-expect-error JS plugin alongside the TS vite config
import { appEnvPlugin } from "./scripts/app-env-plugin.mjs";
import { isMigrationFile } from "./scripts/migration-plan.mjs";

/** The files `src/lib/db.ts` globs — same directory, same non-recursive scope. */
function hasGlobbedMigrations(root: string): boolean {
  try {
    return readdirSync(join(root, "migrations")).some(isMigrationFile);
  } catch {
    return false;
  }
}

/**
 * Finish PGLite bootstrap during dev-server setup (before traffic). Vite awaits
 * async `configureServer` hooks. Production: `src/lib/db` kicks `ensureDbReady`
 * on import.
 *
 * Vite awaiting the hook puts this on time-to-first-render, so an app with no
 * migrations — no schema to apply — skips it entirely rather than paying for a
 * PGLite instance it never queries.
 */
function pgliteBootstrapPlugin(): Plugin {
  return {
    name: "app-builder:pglite-bootstrap",
    apply: "serve",
    async configureServer(server) {
      if (!hasGlobbedMigrations(server.config.root)) return;
      try {
        const mod = (await server.ssrLoadModule("/src/lib/db.ts")) as {
          ensureDbReady?: () => Promise<void>;
        };
        if (typeof mod.ensureDbReady === "function") {
          await mod.ensureDbReady();
        }
      } catch (err) {
        console.error("[app-builder] DB bootstrap failed:", err);
        throw err;
      }
    },
  };
}

/**
 * Live-preview OAuth popup — handled HERE so the agent never has to create a
 * `/auth/popup` route (and cannot break it by scaffolding a React page that
 * paints the full app shell in the popup).
 *
 * `signIn` (client.ts) opens `/auth/popup?providerId=…` in a top-level window.
 * This middleware runs before TanStack Start, calls `handleAuthPopupRequest`,
 * and returns the 302 / completion HTML. Deployed apps do not use the popup
 * (full-page OAuth redirect), so `apply: "serve"` is enough.
 */
function authPopupPlugin(): Plugin {
  return {
    name: "app-builder:auth-popup",
    apply: "serve",
    configureServer(server) {
      // Register immediately (not in a returned post-hook) so we run BEFORE
      // TanStack Start / the SPA HTML fallback. A model-authored
      // `src/routes/auth/popup.tsx` React page must never win this path.
      server.middlewares.use(async (req, res, next) => {
        try {
          const rawUrl = req.url ?? "";
          const pathOnly = rawUrl.split("?", 1)[0] ?? "";
          if (pathOnly !== "/auth/popup") {
            next();
            return;
          }
          if ((req.method ?? "GET").toUpperCase() !== "GET") {
            res.statusCode = 405;
            res.setHeader("content-type", "text/plain; charset=utf-8");
            res.end("Method Not Allowed");
            return;
          }

          const host = String(
            req.headers["x-forwarded-host"] ?? req.headers.host ?? "localhost:8080",
          );
          const proto = String(
            req.headers["x-forwarded-proto"] ??
              ((req.socket as { encrypted?: boolean } | undefined)?.encrypted ? "https" : "http"),
          );
          const requestHeaders = new Headers();
          for (const [key, value] of Object.entries(req.headers)) {
            if (value === undefined) continue;
            if (Array.isArray(value)) {
              for (const v of value) requestHeaders.append(key, v);
            } else {
              requestHeaders.set(key, value);
            }
          }
          // Ensure Host is the public preview host so Better Auth's dynamic
          // baseURL / redirect_uri match the popup origin.
          if (!requestHeaders.has("host")) requestHeaders.set("host", host);

          const request = new Request(`${proto}://${host}${rawUrl}`, {
            method: "GET",
            headers: requestHeaders,
          });

          const mod = (await server.ssrLoadModule("/src/lib/auth/popup.server.ts")) as {
            handleAuthPopupRequest: (req: Request) => Promise<Response>;
          };
          const response = await mod.handleAuthPopupRequest(request);

          res.statusCode = response.status;
          // Preserve multiple Set-Cookie headers (OAuth state + session).
          const setCookies =
            typeof response.headers.getSetCookie === "function"
              ? response.headers.getSetCookie()
              : [];
          response.headers.forEach((value, key) => {
            if (key.toLowerCase() === "set-cookie") return;
            res.setHeader(key, value);
          });
          for (const cookie of setCookies) {
            res.appendHeader("set-cookie", cookie);
          }
          const body = Buffer.from(await response.arrayBuffer());
          res.end(body);
        } catch (err) {
          console.error("[app-builder] /auth/popup handler failed:", err);
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader("content-type", "text/plain; charset=utf-8");
            res.end("auth popup failed");
          }
        }
      });
    },
  };
}

/**
 * ── STUBS CLOUDFLARE PAGES (worker < 25 Mo) ─────────────────────────────
 * La limite Functions est 25 Mo ; sans stubs le worker fait ~26,5 Mo.
 * Gate : CF_PAGES=1 (posé par la plateforme sur chaque build Pages — jamais
 * "true") ; STUB_CLOUDFLARE=true est l'override local.
 *
 * STUBS SÛRS UNIQUEMENT :
 *  • pglite  : n'est atteint que si DATABASE_URL est absent (or la prod CF
 *    l'exige — le driver réel est `postgres` ci-dessous) ;
 *  • pg      : node-postgres exige net.Socket, absent de workerd — toute
 *    utilisation réelle échoue déjà.
 * ⚠️ NE PAS stubber `postgres` (porsager) : c'est le driver DB de prod
 * (cloudflare:sockets). Le stubber casserait chaque requête SQL.
 *
 * better-auth n'est stubé QUE si l'auth est désactivée : le stub SSR renvoie
 * 404 sur toutes les routes, donc avec VITE_AUTH_ENABLED=true il doit laisser
 * passer le VRAI module (sinon /api/auth/* répond 404 body vide en prod).
 *
 * Trois couches d'application, car le bundle Nitro ne traverse pas
 * toujours le resolver Vite : (1) resolve.alias, (2) cfStubPlugin via
 * resolveId (tous les environnements Vite), (3) nitro({ alias }).
 * Vérification : scripts/assert-worker-stubs.mjs (postbuild:cfstubs).
 */
const stubCloudflare =
  !!process.env.CF_PAGES || process.env.STUB_CLOUDFLARE === "true";

/** Auth active au build (le workflow de déploiement pose "true"). */
const authEnabledAtBuild = process.env.VITE_AUTH_ENABLED === "true";

/** Modules better-auth stubés quand — et seulement quand — l'auth est off. */
const AUTH_STUB_MODULES = [
  "better-auth",
  "better-auth/plugins",
  "better-auth/tanstack-start",
  "better-auth/react",
  "better-auth/api",
  "better-auth/cookies",
  "better-auth/oauth2",
  "@better-auth/core",
  "@better-auth/kysely-adapter",
] as const;

const CF_STUB_ALIASES: { find: RegExp; replacement: string }[] = [
  { find: /^@electric-sql\/pglite$/, replacement: "src/lib/db/pglite-stub.ts" },
  { find: /^pg$/, replacement: "src/lib/db/pg-stub.ts" },
  ...(authEnabledAtBuild
    ? []
    : [
        { find: /^better-auth$/, replacement: "src/lib/auth/stub-ssr.ts" },
        { find: /^better-auth\//, replacement: "src/lib/auth/stub-ssr.ts" },
        { find: /^@better-auth\//, replacement: "src/lib/auth/stub-ssr.ts" },
      ]),
];

/** Couche 3/3 : les mêmes alias, sous la forme attendue par nitro({ alias }). */
function cfNitroAliases(): Record<string, string> {
  const alias: Record<string, string> = {
    "@electric-sql/pglite": resolvePath(process.cwd(), "src/lib/db/pglite-stub.ts"),
  };
  if (!authEnabledAtBuild) {
    const stub = resolvePath(process.cwd(), "src/lib/auth/stub-ssr.ts");
    for (const module of AUTH_STUB_MODULES) alias[module] = stub;
  }
  return alias;
}

function cfStubPlugin(): Plugin {
  return {
    name: "app-builder:cf-stubs",
    enforce: "pre",
    resolveId(source) {
      if (!stubCloudflare) return null;
      for (const entry of CF_STUB_ALIASES) {
        if (entry.find.test(source)) {
          return resolvePath(process.cwd(), entry.replacement);
        }
      }
      return null;
    },
  };
}

// `0.0.0.0:8080` is the live-preview contract — don't change host/port.
// The dev server starts once `src/router.tsx` and `src/routes/` exist — see
// AGENTS.md § "First scaffold".
export default defineConfig(withServerEnv(({ command, isPreview }) => ({
  server: {
    host: "0.0.0.0",
    port: 8080,
    strictPort: true,
    // Sur Windows, le watcher Vite suit `.vercel/output` (sorties de build
    // verrouillées par le système) et spamme `EBUSY` jusqu'à faire tomber le
    // serveur de dev. Ces dossiers ne contiennent aucun code source.
    watch: {
      ignored: [
        "**/.vercel/**",
        "**/node_modules/**",
        "**/.git/**",
        "**/screenshots/**",
        "**/.tools/**",
        "**/dist/**",
      ],
    },
  },
  preview: {
    host: "127.0.0.1",
    port: 8081,
    strictPort: true,
  },
  resolve: {
    tsconfigPaths: true,
    // Couche 1/3 des stubs Cloudflare — cf. section STUBS en tête de fichier.
    ...(stubCloudflare
      ? CF_STUB_ALIASES.map((entry) => ({
          find: entry.find,
          replacement: resolvePath(process.cwd(), entry.replacement),
        }))
      : []),
  },
  plugins: [authStubSsr(), cfStubPlugin(), 
    pgliteBootstrapPlugin(),
    // Before tanstackStart so /auth/popup never falls through to the SPA.
    authPopupPlugin(),
    // Dev-only /__app-env, read by scripts/check-auth-invariant.mjs.
    appEnvPlugin(),
    // PWA head + ?install=1 tutorial page; runs before Start/Nitro.
    grokPwaPlugin(),
    tailwindcss(),
    tanstackStart(),
    ...(command === "build" || isPreview
      ? [
          nitro({
            // The repository feeds both Vercel and Netlify previews. Pinning
            // this to Vercel made Netlify publish assets without the SSR
            // function, so every application route returned its 404 page.
            preset: process.env.CF_WORKER === "true" ? "cloudflare_module" : process.env.CF_PAGES
              ? "cloudflare-pages"
              : process.env.NETLIFY === "true"
                ? "netlify"
                : "vercel",
            // Couche 3/3 des stubs Cloudflare : le bundle serveur Nitro ne
            // traverse pas toujours le resolver Vite — alias au niveau Nitro.
            // Clés exactes (pas de "pg" : le matching par préfixe de Nitro
            // pourrait avaler "pglite"). cfStubPlugin gère pg strictement.
            alias: stubCloudflare ? cfNitroAliases() : undefined,
            // Rolldown can otherwise split TanStack Start's SSR facade into a
            // circular pair and emit an undefined `ssr_exports` binding.
            inlineDynamicImports: true,
            // Auto-registers server/middleware/* (the PWA install page +
            // manifest + head-tag middleware). Nitro v3 defaults serverDir to
            // false, so removing this silently unwires /?install=1 on deploys.
            serverDir: "./server",
            // ⚠️ SÉCURITÉ PREMIUM (session S1) : les fiches de nosographie et
            // les cas « Signes » ne sont PLUS des actifs statiques publics.
            // Elles vivent dans `private/content/**` et sortent uniquement par
            // la route `/content/$type/$file`, contre un jeton de contenu.
            // Aucune règle de cache PUBLIC ne doit être déclarée ici : Nitro
            // l'appliquerait à la réponse du worker et un CDN resservirait le
            // 200 d'un client licencié à un visiteur anonyme. Le garde pose
            // lui-même `Cache-Control: private, max-age=60` + `Vary`.
            //
            // Seuls les APERÇUS publics (projection titre/objectif) gardent un
            // cache court : ils ne contiennent aucun contenu médical rédigé.
            routeRules: {
              "/content/previews/**": {
                headers: { "cache-control": "public, max-age=60, s-maxage=300" },
              },
            },
          }),
        ]
      : []),
    viteReact(),
  ],
})));