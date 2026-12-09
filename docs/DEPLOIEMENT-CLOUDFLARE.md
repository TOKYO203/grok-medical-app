# Déploiement Cloudflare — Worker `optimus`

**Depuis le 2026-11-12, la production est le Worker `optimus`, URL canonique
unique : https://optimus.carabin.workers.dev** (déployé automatiquement par
`.github/workflows/deploy-worker.yml` sur push vers `main` ; `BETTER_AUTH_URL`
pointe sur cette même URL). L'ancien Worker doublon `optimus-medical-prod` a
été mis à jour une dernière fois puis retiré du workflow (PR #495, #496) :
**à supprimer dans le dashboard Cloudflare**. Le projet Cloudflare Pages
`optimusmedical` est **en pause** : il ne sert plus le trafic et son build git
ne doit pas être réactivé. Les sections « Pages » ci-dessous sont conservées
pour l'historique et pour la migration inverse éventuelle.

## Modes de build (état 2026-11-29)

| Commande | Cible | Authentification | Statut |
| --- | --- | --- | --- |
| `npm run build` | artefact de production + budget + smoke | **réelle**, forcée au build | actif |
| `npm run build:prod-path` | chemin de production (CI bloquante), sans smoke | **réelle**, forcée au build | actif |
| `npm run build:worker` | Worker Cloudflare (limite 64 MiB) | la valeur de `VITE_AUTH_ENABLED` (le déploiement pose `true`) | actif |
| `npm run build:cloudflare` | — | — | **gelé** : échoue avec un message explicite |

**Pourquoi `build:cloudflare` est retiré du chemin nominal** : l'ancienne
commande ne posait ni `CF_PAGES` ni `STUB_CLOUDFLARE`. `vite.config.ts` ne
sélectionnait donc pas le preset Pages, les stubs `better-auth` restaient
inactifs et `postbuild:cfstubs` sortait aussitôt (« build non-Cloudflare : rien
à vérifier »). Le nom promettait Cloudflare, la commande produisait le chemin
Vercel — avec le vrai `better-auth` depuis la règle d'auth des artefacts. Deux
modes pour un nom : c'est l'ambiguïté que
`scripts/refuse-frozen-pages-build.mjs` interdit désormais.

**Règle d'auth des builds** (`scripts/with-app-env.mjs`) : un build d'artefact
(non Cloudflare) force `VITE_AUTH_ENABLED=true`, sinon le stub SSR cuit un
`/api/auth/get-session` en 404 vide. Un build Cloudflare (`CF_PAGES`,
`CF_WORKER` ou `STUB_CLOUDFLARE=true`) conserve la valeur fournie :
`vite.config.ts` décide des alias `better-auth` avec ce même drapeau et
`assert-worker-stubs.mjs` le revérifie sur le worker produit.

**Migration inverse** (réactiver Pages) : poser `CF_PAGES=1` et
`postbuild:cfstubs`, avec la limite 25 MiB — voir les sections historiques
ci-dessous. Aucune commande ne le fait par défaut.

## Ménage du 2026-11-12 (résumé)

- Incident 500 corrigé : le middleware `server/middleware/grok-pwa.ts`
  importait dynamiquement des modules virtuels à chaque requête GET et faisait
  échouer toutes les routes (PR #493).
- Le sous-domaine workers.dev du compte est `carabin` : l'URL canonique est
  `https://optimus.carabin.workers.dev` (l'ancienne `optimus.on.workers.dev`
  n'a jamais existé). `workers_dev=true` est injecté dans le wrangler.json
  généré (PR #494).
- Un seul déploiement Worker désormais : la ligne
  `--name optimus-medical-prod` a été retirée du workflow (PR #496).
- À supprimer manuellement dans les dashboards (non scriptable via API) :
  - Cloudflare : Worker `optimus-medical-prod` (doublon), projets Pages
    `optimusmedical` et `grok-medical-app` (en pause).
  - Netlify : site `cheerful-otter-56f2b3` (voir section « Vestige Netlify »).

## Réglages attendus dans le dashboard Cloudflare

| Réglage | Valeur |
| --- | --- |
| Production branch | `main` |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Node version | 22 (`NODE_VERSION`) |

## Pourquoi le build échouait avant cette PR

`npm run build` se termine par deux smoke HTTP Node
(`scripts/smoke-built-server.mjs`, `scripts/survey-security-built-smoke.mjs`)
qui démarrent le serveur Nitro construit et lui envoient des requêtes réelles.
Ces scripts savaient trouver la sortie de deux presets uniquement :

- `netlify` → `.netlify/functions-internal/server/main.mjs`
- `vercel` → `.vercel/output/functions/__server.func/index.mjs`

Sur Cloudflare Pages, `vite.config.ts` sélectionne le preset
`cloudflare-pages` (via `CF_PAGES`, posé automatiquement par la plateforme) :
le serveur sort en `dist/_worker.js`, **ciblé pour le runtime workerd**, qui ne
peut pas être démarré dans le Node du build. Les smoke cherchaient donc un
fichier inexistant et faisa échouer **chaque déploiement Cloudflare**, ce qui a
figé la production sur un build ancien.

Le correctif : les deux smoke détectent `CF_PAGES`, vérifient que
`dist/_worker.js` existe, puis sortent proprement (exit 0). Le smoke HTTP
reste la référence sur Vercel/Netlify et dans la CI (preset `vercel`).

## Variables d'environnement

- `VITE_*` (Supabase, LemonSqueezy, licence) : dans `.env.production`,
  commité — inlinées au build, rien à configurer côté Pages.
- Sels serveur (`RESPONSE_SALT`, `RATE_LIMIT_SALT`) : secrets de runtime à
  poser dans **Settings → Environment variables** du projet Pages. Sans eux,
  les soumissions d'enquête échouent fermé (503) en production.
- `DATABASE_URL` : optionnel au build ; `scripts/migrate.mjs` saute
  proprement s'il est absent (le fallback PGLite migre seul).

## Vestige Netlify

Le site Netlify `cheerful-otter-56f2b3` est un vestige d'une ancienne
installation (crédits de build épuisés, build `build:netlify`). Il n'est pas
la production : à supprimer ou déconnecter du dépôt pour éviter toute
confusion.

## Vestige Vercel — intégration non utilisée

**Vercel n'est pas une cible de déploiement** (décision OPS-8,
`docs/DECISIONS.md`). La production est le Worker Cloudflare `optimus`
ci-dessus. Conséquences pratiques :

- Le check « Vercel » qui apparaît sur les PR est produit par l'**application
  GitHub installée côté Vercel**, pas par un workflow du dépôt : il n'existe
  ni `.github/workflows/*vercel*` ni fichier `vercel.json`. Il n'est donc pas
  retirable par un commit.
- Ce check **ne fait pas partie** des contrôles requis de la protection de
  `main` (`Build prod (Cloudflare)`, `Suite de tests (bloquante)`,
  `Secret scan (delta)`, `Production dependency audit`). Son échec ne bloque
  aucune fusion et ne doit pas être traité comme une condition de livraison.
- `.vercel/` à la racine est un artefact de build local ignoré, sans lien avec
  la production.
- Pour faire disparaître le check, le fondateur doit **déconnecter le dépôt
  dans le tableau de bord Vercel** (Settings → Git). Action hors dépôt, non
  scriptable ici.

Si Vercel réapparaît un jour comme cible, il faudra d'abord réactiver un mode
de build Node (le preset `vercel` de `vite.config.ts` et les smoke HTTP sont
conservés pour la CI), puis rétablir l'intégration — ce n'est pas le cas
aujourd'hui.

## Limite de taille du bundle Functions (25 Mo)

Le bundle `dist/_worker.js` est plafonné à **25 Mo**. PGlite (Postgres WASM :
`pglite.wasm` ~3 Mo, `initdb.wasm` ~1,3 Mo, `pglite.data` ~15 Mo) ne doit
donc jamais entrer dans le graphe serveur d'un build Cloudflare : en prod CF,
`DATABASE_URL` est requis et le driver `postgres` (porsager, pur JS) prend
tout. `vite.config.ts` aliasé `@electric-sql/pglite` vers
`src/lib/db/pglite-stub.ts` quand `CF_PAGES=1` : le stub lève une erreur
explicite si le repli PGLite était malgré tout atteint.

Si un futur ajout de contenu repousse le bundle au-dessus de la limite, le log
de build liste les modules > 500 Ko : commencer par là.

## Stubs de bundle : le gate est CF_PAGES, pas STUB_CLOUDFLARE

`vite.config.ts` active les stubs Cloudflare quand **`CF_PAGES`** est posé
(chaîne **"1"**, posée automatiquement par Pages sur chaque build — jamais
"true"). `STUB_CLOUDFLARE=true` reste disponible comme override local pour
reproduire le build CF sur ta machine : `STUB_CLOUDFLARE=true npm run
build:cloudflare`.

Stubs appliqués (worker ~26,5 → ~23,8 MiB, sous la limite de 25 Mo) :

- `@electric-sql/pglite` → `src/lib/db/pglite-stub.ts` (jamais utilisé en
  prod CF : `DATABASE_URL` requis → driver `pg`)
- `postgres` → `src/lib/db/postgres-stub.ts` (idem)
- `better-auth` et `@better-auth/*` → `src/lib/auth/stub-ssr.ts`
  (`VITE_AUTH_ENABLED=false` en production)

Pièges connus :
1. Le champ **Build command du dashboard** Pages écrase le script npm : un
   préfixe `VAR=...` ajouté dans package.json n'apparaît jamais dans le log
   si le dashboard exécute sa propre commande.
2. `CF_PAGES === 'true'` ne matche jamais : la valeur est "1".
3. Ne pas mettre ce drapeau dans `.env.production` : scopé au mode, pas à la
   plateforme — casserait Vercel/Netlify.

## Architecture cible : Workers + Static Assets (déploiement GitHub Actions)

Depuis le 2026-09-04, les Workers acceptent **64 MiB non compressés sur tous
les plans** (les anciens plafonds 3 Mo free / 10 Mo payant compressés sont
supprimés), et `wrangler deploy` bundle le serveur en **un script unique** —
plus de listing de ~450 fichiers `.mjs` (crash `internal error occurred` du
wrangler plateforme 3.x des builds Pages, hors de notre contrôle).

Le plafond Pages Functions (25 MiB + wrangler plateforme figé) a été contourné
une première fois par les stubs (worker ~23,8 MiB), mais la seconde limite
(nombre de modules) est indépassable côté config : le plugin TanStack Start
n'expose aucune option de split serveur (schema vérifié dans les sources).

### Réglages

- `wrangler.jsonc` : `main` = `.output/server/index.mjs`, `assets` =
  `./dist` (binding `ASSETS`), `nodejs_compat`, observabilité activée.
- Build : `npm run build:worker` (preset `cloudflare_module`, stubs actifs).
- Déploiement : `.github/workflows/deploy-worker.yml` sur push vers main,
  `npx wrangler deploy` (wrangler 4 du repo — pas le wrangler plateforme).

### À configurer côté Cloudflare/GitHub (une fois)

1. GitHub → Settings → Secrets → Actions :
   - `CLOUDFLARE_API_TOKEN` (permissions **Workers Scripts : Edit**)
   - `CLOUDFLARE_ACCOUNT_ID`
2. Workers → optimus → Settings → Variables and Secrets : les variables
   runtime que le projet Pages avait (`DATABASE_URL`, `RESPONSE_SALT`,
   `RATE_LIMIT_SALT`, `LICENSE_JWT_SECRET`, …) — un Worker ne partage PAS
   l'environnement du projet Pages.
3. URL : le Worker `optimus` vit sur `https://optimus.carabin.workers.dev`
   (sous-domaine workers.dev du compte : `carabin`). Le domaine
   `optimusmedical.pages.dev` ne peut PAS être attaché à un Worker. Prévoir le
   domaine custom (`optimus-medical.com`) ou rediriger.

### Pages : que devient l'ancienne prod ?

Le projet Pages peut être mis en pause (Settings → Builds & deployments →
Pause) une fois le Worker validé : le build Pages git ne sert plus à rien et
consomme du temps de build. Ne pas le supprimer avant d'avoir validé le
domaine custom.
