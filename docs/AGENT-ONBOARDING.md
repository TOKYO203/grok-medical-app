# Protocole de première connexion — agent IA

Ce document est le point d'entrée de tout agent IA qui ouvre ce dépôt pour la première fois.
Objectif : en quelques minutes, savoir où on est, ce qui est autorisé, et quoi faire. En cas
de conflit entre documents : AGENTS.md (contrat workspace), puis
docs/PROJECT-STATUS.md (état opérationnel), puis présente page, puis
docs/STANDARD-FICHES-COMPLET.md (cahier des charges contenu).

## 1. Le produit en 30 secondes

- **Optimus Formation Médicale** : PWA pour étudiants en médecine, préparant le concours d'internat de Madagascar (référentiel officiel 2025, 236 items).
- **Public international** : le cœur clinique de chaque fiche est UNIVERSEL (OMS, guidelines de référence) ; chaque protocole propre à un pays est un encadré « adaptation locale » (champ `localAdaptations`), jamais la norme. Règle 6 de la charte de présentation.
- **Stack** : React 19 + Vite + TanStack Start + TypeScript + Supabase + Cloudflare Workers.
- **Prod** : Worker `optimus`, https://optimus.carabin.workers.dev — tout push sur `main` déclenche le déploiement automatique (`.github/workflows/deploy-worker.yml`). Ne pas redéployer à la main.

## 2. Ordre de lecture obligatoire

1. `AGENTS.md` (racine) — contrat workspace, règles anti-hallucination et protocole d'audit.
2. `docs/PROJECT-STATUS.md` — état courant : travaux réalisés, PR ouvertes/fermées, SHA des checks et tâches restantes. Le vérifier avant de reprendre un chantier.
3. `docs/AGENT-ONBOARDING.md` (cette page).
4. `docs/AGENT-HANDOFF.md` — état opérationnel, garde-fous, PR en cours et journal de reprise inter-agents. Le vérifier contre GitHub avant d'agir.
5. `docs/GITHUB-ACTIONS-COST-GUIDANCE.md` — règles obligatoires d'usage raisonné des workflows et runners.
6. `docs/MISSION-INTERNATIONAL.md` — plan d'action priorisé des items.
7. `docs/DECISIONS.md` — journal : **une ligne par commit de chantier**.
8. **Si la session touche au contenu médical** : `docs/STANDARD-FICHES-COMPLET.md` et `scripts/pathologies-catalog-integrity.test.mjs` AVANT d'écrire la moindre fiche.

## 3. Où vivent les choses

| Chemin | Rôle | Règle |
|---|---|---|
| `private/content/pathologies/*.json` | Fiches pathologies (~200), PRIVÉES | Servies sous jeton de contenu ; JAMAIS dans `public/` ni `src/` |
| `private/content/signes/*.json` | Fiches signes | PAS encore conformes au standard (tâche ouverte, à aligner) |
| `src/content/data/` | Manifestes, référentiels, programmes (publics) | Ne JAMAIS y déposer une fiche |
| `src/lib/pathologies/` | Chargeur + manifeste des fiches | Chargement via `fetchWithAuth()` ; aucun import de JSON de fiche |

## 4. Commandes utiles

- `npm run content:check` — contrôle qualité contenu (posologies, patterns interdits, sources). À passer après CHAQUE fiche.
- `npm test` — tests scripts + intégrité contenu (dont le test d'intégrité des pathologies).
- `npm run typecheck`, `npm run lint` — avant de conclure une session.
- `npm run release:check` — ensemble complet (test + typecheck + lint + build).

## 5. Règles non négociables (contenu)

1. Sources UNIQUEMENT au niveau racine de la fiche, avec `verifiedAt` daté et URL en HTTPS.
2. Posologies JAMAIS chiffrées : molécules + voies, renvoi au protocole national.
3. Rien d'inventé : valeur non vérifiable → `[À COMPLÉTER AVEC SOURCE]` et signaler UNVERIFIABLE.
4. `reviewStatus` honnête : `pending-medical-review` tant qu'aucun médecin n'a signé ; `reviewed/fully_reviewed` exigent `reviewedBy`.
5. Au moins un callout `urgence`, normalisation Unicode NFC, alignement des tables, unicité de tous les identifiants.
6. Un protocole national ne figure JAMAIS dans le corps universel d'une fiche, seulement en `localAdaptations[]` ou encadré étiqueté.
7. Contrôles avant chaque push : `npm test` + `npm run content:check` au vert.

## 6. Workflow type : enrichir une fiche

1. Choisir l'item prioritaire (`docs/MISSION-INTERNATIONAL.md`, sinon poids au concours).
2. Lire la fiche présente dans `private/content/pathologies/` : si elle existe, l'ENRICHIR et l'aligner au standard — ne jamais repartir de zéro.
3. Vérifier chaque fait avec des sources à jour et datées (OMS d'abord ; protocole national en adaptation locale).
4. Éditer le JSON, passer les contrôles (§ 5.7).
5. Créer une branche dédiée depuis la base appropriée ; ne jamais pousser directement sur `main` et ne jamais contourner les protections de branche.
6. Ouvrir une PR décrivant le problème, la correction, les tests exécutés, les résultats observés et les limites. Pour une fiche, garder un périmètre de changement réduit (idéalement une fiche par PR).
7. Ajouter une ligne dans `docs/DECISIONS.md` si la modification constitue une décision ou un changement durable du chantier.
8. Attendre les checks requis et la revue humaine appropriée avant fusion. Ne jamais annoncer un déploiement sur la seule base d'un push ou d'une PR ; vérifier le workflow de déploiement après fusion.

## 7. Pièges connus — ne pas retomber dedans

- CI rouge qui échoue en quelques secondes ne signifie pas automatiquement que les minutes Actions sont épuisées : lire le message d'erreur du job et vérifier Billing avant de conclure. Voir `docs/GITHUB-ACTIONS-COST-GUIDANCE.md`.
- Page blanche en prod = suspect n°1 : durcissement CSP / scripts inline (cf. correctif commit `39260c8`) ; vérifier `server/middleware/security-headers.ts` et `public/_headers` avant de suspecter l'infra.
- Le format mindmap du dépôt est `root/branches/children/leaves` avec `id/label/detail` : suivre le prototype, pas un format externe.
- Le schéma de fiche en production est `schemaVersion: 1` : ne pas incrémenter sans décision tracée.
- **`node --test` qui échoue en `Error: spawn EPERM`** (Node 26, sandbox DSH Windows : les pipes de `child_process` sont refusés) n'est **pas** une régression de code : relancer avec `node --test --test-isolation=none <fichiers>`. Un `[exit code: 1]` accompagné de `pass = fail = 0` vient souvent de ce spawn, pas d'un test rouge.

## 8. État des chantiers contenu (à jour du 2026-11-21)

- Fiche **Migraine** corrigée et conforme (commit `fef9724`).
- Fiche **Paludisme** enrichie au standard complet (commits `63dfe32` + `9d99bbb`) : drapeaux rouges structurés, encadré « Adaptation locale — Madagascar (PNLP) » (ASAQ 1re intention, AL 2e), 3 sources datées, zéro posologie chiffrée. **Prototype de référence du standard.**
- Le verrou « NE PAS TOUCHER LE CONTENU » (cahier des charges manquant) a été LEVÉ : le cahier des charges est `docs/STANDARD-FICHES-COMPLET.md`.
- **2026-12-01 — Embolie pulmonaire** : `PASS` au validateur du Medical Studio (0 erreur, 0 avertissement) après ajout de `redFlags[]` (reformatage d'énoncés déjà présents) et renommage de la branche « Classer la gravité ». Les drapeaux rouges du corpus sont désormais **rendus en tête de fiche** (`FicheView`) et non plus ignorés. `reviewStatus` reste `pending-medical-review`.
- **2026-12-01 — Fiches `signes`** : le validateur applique maintenant le schéma quiz (`validateSigne`) aux fichiers de `private/content/signes/`. Attention : `preeclampsie.json` y porte un contenu de fiche complète que l'écran « Signes » n'affiche pas — anomalie documentée dans `docs/MEDICAL-STUDIO.md` § 6, à trancher (fiche `pathologies/` complète ou rendu dédié).
- Prochaines fiches à enrichir (ordre suggéré) : éclampsie, hémorragies de la délivrance, état de choc, polytraumatisme, tuberculose, VIH — puis poursuite selon `docs/MISSION-INTERNATIONAL.md`.
- Fiches `signes` : non conformes au standard au-delà du quiz, à aligner en tâche de fond (minimum vital : `schemaVersion`, `reviewStatus`, `updatedAt`, `verifiedAt`, disclaimer, correction de l'attribution « JNDES » dans l'hypocalcémie).

- **2026-12-03 — Livre « Signes & Syndromes »** : 14 chapitres, 110 fiches, index alphabétique des signes, 14 illustrations CC0/DP/CC BY créditées, progression locale et entraînement par deck. Détail : `docs/SIGNES-LIVRE.md`. `reviewStatus` des fiches inchangé (`pending-medical-review`).


## 9. Protocole de collaboration inter-agents — chantier qualité produit

Avant de commencer, chaque agent doit lire `AGENTS.md`, `docs/PROJECT-STATUS.md`, ce document, `docs/AGENT-HANDOFF.md`, `docs/GITHUB-ACTIONS-COST-GUIDANCE.md`, `docs/PRODUCT-QUALITY-STANDARD.md` et, pour le pilote, `docs/ORIENTATION-DIAGNOSTIC-PILOT-AUDIT.md`.

### Mission commune
Améliorer la qualité réelle d'Optimus pour les étudiants en médecine : contenu pédagogique, raisonnement clinique, UX/UI, fiabilité et couverture de tests. Priorité actuelle : prévalidation éditoriale et pédagogique des fiches d'orientation diagnostique, en commençant par « Douleur thoracique ».

### Règles de coordination
- Consulter le journal de reprise et vérifier GitHub avant de reprendre une tâche ; ne pas supposer qu'un état ancien est encore actuel.
- Annoncer dans la PR ou le journal le périmètre exact pris en charge afin d'éviter deux agents sur les mêmes fichiers.
- Une tâche = une branche/PR ciblée ; éviter les modifications concurrentes d'un même fichier.
- Ne pas réécrire en masse le contenu médical. Distinguer les corrections éditoriales sûres des questions cliniques à soumettre à un médecin.
- Ne pas modifier les flux de paiement, checkout, webhooks, RPC commerciaux, commandes d'achat ou délivrance de licences liée au paiement.
- Ne pas travailler sur Vercel dans le cadre du chantier actuel.
- Ne pas fusionner, déployer, ni changer un statut de validation médicale sans preuve et autorisation appropriées.

### Priorités courantes
1. Consulter `docs/PROJECT-STATUS.md` et vérifier les HEAD/checks GitHub exacts ; les anciennes listes de PR dans ce document sont historiques.
2. Terminer les contrôles du tableau de bord documentaire #739 après sa reconstruction depuis le `main` courant.
3. Vérifier que les PR techniques #721, #723, #724, #726, #728, #730 et #732 à #737 restent vertes sur leurs HEAD respectifs ; ne jamais réutiliser le statut vert d'un SHA antérieur.
4. Garder les contrôles de sécurité fail-closed, le test du corpus réel, les E2E mobile et les tests de synchronisation dans la CI.
5. Terminer le triage produit restant (#636) et préparer un paquet de revue humaine complet, sans demander la revue avant la fin des travaux internes.
6. La revue humaine médicale des 346 fiches et du pilote « Douleur thoracique » intervient en toute dernière étape ; aucun statut de validation ne doit être modifié par un agent IA.

### Format obligatoire de compte rendu d'agent
- Tâche et fichiers concernés.
- État initial vérifié (liens, SHA, PR).
- Modifications réalisées et justification.
- Tests réellement exécutés et résultats exacts.
- Limites, risques et questions à soumettre à un humain.
- Prochaine action précise.
