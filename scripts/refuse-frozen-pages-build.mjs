#!/usr/bin/env node
/**
 * GARDE-FOU R3 — refuse un build « Cloudflare » ambigu.
 *
 * Constat (2026-11-29) : `npm run build:cloudflare` n'a jamais posé `CF_PAGES`
 * ni `STUB_CLOUDFLARE`. `vite.config.ts` ne sélectionnait donc pas le preset
 * cloudflare-pages, les stubs better-auth restaient inactifs, et
 * `postbuild:cfstubs` sortait aussitôt (« build non-Cloudflare : rien à
 * vérifier »). Le nom promettait Cloudflare, la commande produisait le chemin
 * de production Vercel — avec, depuis la règle d'auth des artefacts, le VRAI
 * better-auth. Deux modes pour un nom : c'est exactement l'ambiguïté à
 * supprimer.
 *
 * Décision : Cloudflare Pages est GELÉ (docs/DEPLOIEMENT-CLOUDFLARE.md — projet
 * `optimusmedical` en pause, build git à ne pas réactiver ; la prod est le
 * Worker). Ce nom de script est donc retiré du chemin nominal et ce garde-fou
 * échoue avec le mode correct à utiliser.
 */
const MESSAGE = [
  "[build:cloudflare] build gelé et ambigu — aucune brique n'est produite.",
  "",
  "Cloudflare Pages est officiellement gelé : le projet `optimusmedical` est en",
  "pause, ne sert plus le trafic et son build git ne doit pas être réactivé",
  "(voir docs/DEPLOIEMENT-CLOUDFLARE.md). L'ancienne commande ne posait ni",
  "CF_PAGES ni STUB_CLOUDFLARE : elle construisait le chemin de production",
  "Vercel tout en s'appelant « cloudflare ».",
  "",
  "Utilise à la place :",
  "  • npm run build:prod-path  → chemin de production (Vercel/Netlify), auth réelle ;",
  "  • npm run build:worker     → Worker Cloudflare (limite 64 MiB), seul déploiement CF actif ;",
  "  • npm run build            → build complet + budget + smoke.",
  "",
  "Pour réactiver Pages un jour : cf. la section « migration inverse » de",
  "docs/DEPLOIEMENT-CLOUDFLARE.md (CF_PAGES=1 + postbuild:cfstubs, limite 25 MiB).",
].join("\n");

export { MESSAGE };

// Exécution directe uniquement : le module reste importable par son test.
if (process.argv[1] && process.argv[1].endsWith("refuse-frozen-pages-build.mjs")) {
  console.error(MESSAGE);
  process.exit(1);
}
