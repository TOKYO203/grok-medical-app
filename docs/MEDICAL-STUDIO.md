# Medical Studio — ce qui a été créé et comment l'utiliser

## 1. Pourquoi ce socle, et pas 14 plugins

Le cahier des charges décrit 14 rôles. Dans DSH, un **plugin** est un paquet de
code (Host/Client, outils, slots, services). La plupart des rôles décrits sont
des **presets d'agents**, des skills ou des prompts. Créer 14 bundles séparés
aurait multiplié la maintenance sans améliorer le travail.

Le socle livré suit donc la règle inverse : **un seul bundle**, huit presets
légers, quinze outils, un guard de sécurité. Les rôles PM, Business, Git, Release
et Dev sont des presets, pas des plugins supplémentaires.

**Mode d'emploi fondateur** (premier message, scénarios, limites, dépannage) :
`docs/HUB-MEDICAL-GUIDE.md`.

## 2. Ce qui est installé

`@local/dsh-medical-studio@0.7.5`, dans le profil DSH Desktop, sans dépendance
externe. La 0.3.0 a ajouté le schéma `signes` au validateur (le schéma est choisi
par le chemin de la fiche, jamais par sa forme) et la cible de délégation `dev`.
La 0.4.0 a étendu les capacités **en lecture seule** du Hub : lint du corpus en
commande fixe, recherche dans `src`/`server`/`tests`, lecture d'image, objectif
multi-tours, et allow-list `web_fetch` élargie aux sociétés savantes citées. La
0.5.0 a ajouté `medical_hub_status` : un tableau de bord qui valide tout le
corpus en une passe et le trie par blocage, par code d'erreur et par priorité.
La 0.6.0 ajoute la **boucle de livraison bornée** — `medical_git` (branche,
commit, push, PR), `medical_test_run` (tests explicites), un preset Git qui lit
vraiment le dépôt, et le tableau de bord pour les presets en lecture seule. La
0.6.1 ajoute `medical_git checks` (statut CI réel de la PR, checks requis
d'abord) et ouvre le typecheck au Hub. La 0.6.2 ajoute `medical_git sync`
(fetch + fast-forward de main), fait partir les branches de `origin/main` par
défaut, et ajoute le premier contact et le guide fondateur
(`docs/HUB-MEDICAL-GUIDE.md`). La 0.7.0 ajoute la **bibliothèque médicale
locale** (`medical_library_search` / `medical_library_open`, index texte de
`E:\medecine` hors dépôt), élargit les hôtes `web_fetch` aux bases PubMed/PMC/
Europe PMC/Cochrane, et ajoute `medical_git merge` : le Hub merge la PR sur ordre
explicite du fondateur, après des checks requis verts. La 0.7.1 ajoute
`medical_preview_check` (HTTP loopback 127.0.0.1:8080/8081, titre et texte
attendu, sans navigateur) et accepte un sandbox **partiel** pour les runners
fixes quand `allowPartialSandbox` est activé, avec un `sandboxWarning` explicite.
La 0.7.2 ajoute la capture headless optionnelle de `medical_preview_check`
(`screenshot: true`, Chromium/Playwright installé sur l'hôte) : PNG sous
`.dsh-medical-audit/`, erreurs console/page, puis lecture par `read_image`.
La 0.7.3 ajoute `medical_dev_server` (`start`/`stop`/`status`) : commande fixe
`node scripts/with-app-env.mjs vite dev --host 0.0.0.0 --port <port>`, PID et
logs sous `.dsh-medical-audit`, et un serveur non démarré par l'outil n'est
jamais tué.
La 0.7.4 élargit le Dev guard aux modules sensibles sur mission explicite :
`src/lib/auth`, `src/lib/security`, `src/lib/checkout`, `src/lib/cloud` et
`src/server` deviennent écrivables, tandis que l'ECG, l'auscultation, les
données de contenu et les calculateurs restent protégés. Le Hub peut donc
déléguer une mission auth / paiements / cloud à Dev, sans shell et sans accès
aux secrets, `.env`, clés, migrations appliquées ou prix sans source.
La 0.7.5 ajoute `medical_dev_run lint` (ESLint, lecture seule) et étend
`medical_test_run` aux fichiers `.test.*` explicites sous `scripts/` (tests
product-copy et business-model) ; le démarrage du serveur de dev attend
désormais jusqu'à 120 s.
La publication clinique reste humaine et signée.

| Preset | Identifiant | Rôle | Écriture |
|---|---|---|---|
| Hub médical | `medical-hub` | Diagnostic, délégation, vérification, livraison sur branche | Git borné uniquement |
| Atelier contenu | `medical-content` | Rédige une fiche JSON | `private/content/**/*.json` uniquement |
| QA médicale | `medical-qa` | Audit et gate de publication | Aucune |
| Projet médical | `medical-pm` | Backlog, priorisation, état réel | Aucune |
| Business médical | `medical-business` | Marché, prix, coûts, scénarios | Aucune |
| Git médical | `medical-git` | `status`/`diff`/`log`/`checks` réels, revue de commits et PR | Aucune |
| Release médicale | `medical-release` | Checklist de release et rollback | Aucune |
| Grok Medical Dev | `medical-dev` | Code, tests et typecheck fixe | `src/` et `tests/` ; auth, paiements, cloud et `src/server` sur mission explicite ; ECG, auscultation, contenu et calculateurs protégés |

## 3. Les quinze outils

| Outil | Ce qu'il fait | Écrit-il ? |
|---|---|---|
| `medical_library_search` | Cherche dans l'index local de la bibliothèque `E:\medecine` (PDF extraits hors dépôt) : fichier, page, score, extrait borné. Hub uniquement | Non (lecture seule) |
| `medical_library_open` | Ouvre une page précise de l'index et renvoie le chemin du PDF d'origine | Non (lecture seule) |
| `medical_preview_check` | Vérifie une preview locale par HTTP loopback : statut, titre, texte attendu dans le HTML. Avec `screenshot: true`, capture un PNG headless (Chromium/Playwright) et rapporte les erreurs console/page. Hub uniquement | Non (lecture seule, capture sous `.dsh-medical-audit/`) |
| `medical_dev_server` | Démarre, arrête ou inspecte le serveur de dev (commande fixe `node scripts/with-app-env.mjs vite dev --host 0.0.0.0 --port <port>`), PID et logs sous `.dsh-medical-audit`. Un serveur non géré n'est jamais tué. Hub uniquement | Oui (processus + fichiers d'état) |
| `medical_git` | Livraison bornée : `status`, `diff`, `log`, `checks`, `sync`, branche `medical-hub/*`, commit de chemins déclarés, push, PR, merge sur ordre explicite. Refuse main/master, force, secrets, index hors périmètre et lint contenu en échec | Oui, via Git uniquement |
| `medical_test_run` | Exécute 1 à 10 fichiers de test explicites sous `src/`, `tests/` ou `scripts/`, via le sandbox. Ni glob, ni dossier, ni npm, ni shell | Non (les tests peuvent écrire dans le dépôt) |
| `medical_hub_status` | Valide tout le corpus en une passe : statuts, fiches bloquées, codes d'erreur par fiche, couverture des six priorités d'AGENTS.md, plan d'actions borné. Tous les presets qui montent `medical-tools` | Non (lecture seule) |
| `medical_content_inventory` | Compte les fiches, statuts, sources manquantes, publiées sans relecteur | Non (audit seul) |
| `medical_content_validate` | Valide une fiche contre le standard et le scan sécurité | Non (audit seul) |
| `medical_apply_fiche` | Écrit une fiche ; force `reviewStatus: pending-medical-review` et `reviewedBy: null` | Oui, fiches JSON uniquement |
| `medical_publish_gate` | PASS seulement si schéma + sécurité + revue humaine **signée** + hash identique | Non (audit seul) |
| `medical_security_scan` | Secrets, code dangereux, injection, sources interdites, dosages | Non (audit seul) |
| `medical_delegate` | Le Hub délègue à `medical-content`, `medical-qa` ou `medical-dev` | Non ; l'enfant agit sous son propre guard |
| `medical_dev_run` | Commande fixe : `content-check` (lint du corpus, n'écrit rien) et `lint` (ESLint, n'écrit rien) pour Hub/QA/Dev, `typecheck` (`routes:generate` + `tsc`, réécrit l'arbre de routes généré) pour le Hub et Dev | Oui, uniquement les effets du typecheck |
| `medical_audit_read` | Relit les derniers enregistrements d'audit | Non |

Le journal `.dsh-medical-audit/audit.jsonl` contient le hash du fichier, le
verdict, les compteurs et les codes de findings. Pour `medical_hub_status`, il
ne contient que le total, les verdicts, les codes agrégés et l'état des
priorités. **Aucun contenu de fiche, aucun secret, aucun chemin de fiche dans le
tableau de bord agrégé.**

## 4. Architecture de sécurité

```text
Preset (persona + guard + outils)
        │
        ├── guard : liste blanche d'outils, racine du dépôt,
        │           écriture limitée à private/content/**/*.json,
        │           refus des secrets, fetch HTTPS allow-listé
        │
        ├── outils médicaux : lecture / validation / gate / scan / audit
        │
        └── journal d'audit : hash-only, rotation 5 Mio
```

Contrôles appliqués :

- **Moindre privilège** : chaque preset a une liste blanche ; `bash`, terminaux,
  `workflow`, `plugin_manager`, schedules et outils inconnus sont refusés.
- **Confinement** : lectures dans le dépôt ; recherches limitées à `docs`,
  `private/content`, `scripts` pour les presets médicaux (le Hub atteint en plus,
  en lecture seule, `src`, `server` et `tests` pour analyser le code qu'il doit
  juger), et à `src`, `scripts`, `tests`, `server`, `docs` pour Dev. Les
  écritures de fiches passent uniquement par `medical_apply_fiche` ; Dev écrit
  uniquement dans `src/` et `tests/`, extensions limitées, chemins protégés
  refusés.
- **Anti-traversée** : `path.resolve`, `path.relative`, `lstat`/`realpath`,
  refus des symlinks et des parents inexistants.
- **Anti-secrets** : `.env*`, clés privées, `id_rsa`, `.ssh`, `.aws`, `.azure`,
  `.gnupg`, `.git` refusés avant lecture. Dev ne lit pas `private/`,
  `.dsh-medical-audit` ni `.dsh-medical-reviews`.
- **Réseau** : `web_fetch` HTTPS uniquement, hôte allow-listé, pas d'IP, pas de
  localhost, pas d'identifiants dans l'URL, port 443 seulement. Dev n'a pas de
  web.
- **Publication** : le gate exige un statut publié, un `reviewedBy` humain **et**
  un enregistrement de revue signé Ed25519 dont le hash SHA-256 correspond à la
  fiche. Le preset Contenu ne peut ni signer ni écrire cet enregistrement.
- **Délégation** : cible fixe `content`/`qa`/`dev`, profondeur 1, tâche ≤ 4 000
  caractères, 3 enfants actifs maximum par session Hub, audit par hash. Une tâche
  Dev exige en plus des critères d'acceptation vérifiables ; le Hub n'a **pas**
  `subagent`/`subagent_fork`, `medical_delegate` est le seul chemin de création.
- **Dev** : aucun shell, `npm test` interdit. `medical_dev_run typecheck` et
  `lint` sont partagés par le Hub et Dev (`routes:generate` + `tsc`), et
  `medical_test_run`
  exécute uniquement des fichiers `.test.*` nommés, sous `src/` ou `tests/`, avec
  `sandbox.confine`, environnement nettoyé, timeout, sortie bornée et redaction.
  Les runners refusent un sandbox absent ou partiel.
- **Git** : `medical_git` n'accepte que dix actions et des argv fixes. Le Hub
  peut lire `status`/`diff`/`log`/`checks`, synchroniser `main` (`sync` :
  fetch + fast-forward), créer une branche `medical-hub/*` depuis `origin/main`,
  committer des chemins déclarés sous `src/`, `tests/`, `private/content/`,
  `dsh-plugins/` ou `docs/`, pousser cette branche, ouvrir une PR et la merger
  sur ordre explicite après des checks requis verts (`merge`). Il ne peut ni
  viser main/master, ni forcer, ni merger sans checks. Un commit refuse un
  secret dans le diff indexé, un fichier déjà indexé hors périmètre, un diff
  tronqué et un lint contenu en échec. Le preset Git reçoit
  `status`/`diff`/`log`/`checks`.
- **Audit** : chaque validation, gate, scan, apply, délégation, typecheck, test,
  action Git et PR écrit un enregistrement JSONL borné et redacté.

### 4.1 Permissions réelles du Hub médical (au 2026-12-02, 0.7.1)

| Capacité | Hub | Pourquoi |
|---|---|---|
| Lire le dépôt (hors secrets) | ✅ | `read` confiné à la racine, secrets refusés avant lecture |
| Chercher dans `docs`, `private/content`, `scripts`, `src`, `server`, `tests` | ✅ | élargi : il juge du code qu'il ne pouvait pas parcourir |
| Ouvrir une image (`read_image`) | ✅ | même résolution de chemin que `read` |
| Tableau de bord et triage (`medical_hub_status`) | ✅ | valide tout le corpus, trie par blocage et par priorité, n'écrit rien |
| Inventaire, validation, scan, gate, audit | ✅ | outils en lecture seule |
| Lancer le lint du corpus | ✅ | `medical_dev_run content-check`, commande fixe, n'écrit rien |
| Lancer des tests explicites | ✅ | `medical_test_run`, 10 fichiers max sous `src/`, `tests/` ou `scripts/`, sandbox obligatoire |
| Vérifier une source (`web_fetch`) | ✅ | institutions + sociétés savantes citées (ESC, CNGOF, SFAR, SPILF, OMS, HAS…) |
| Déléguer à Contenu / QA / Dev | ✅ | cible fixe, profondeur 1, 3 enfants max, tâche ≤ 4 000 caractères |
| Tenir un objectif sur plusieurs tours | ✅ | `create_goal`/`update_goal`, Hub uniquement, depuis la 0.4.0 |
| Synchroniser `main` (`sync`) | ✅ | `medical_git sync` : fetch + fast-forward, jamais de force |
| Créer une branche, committer, pousser, ouvrir une PR | ✅ | `medical_git` : branche `medical-hub/*` depuis `origin/main`, chemins déclarés, jamais main, jamais force |
| Lire le statut CI de la PR | ✅ | `medical_git checks`, checks requis d'abord, repli documenté sur tous les checks |
| Écrire une fiche | ❌ | délégué à l'Atelier (`medical_apply_fiche`, revue forcée à pending) |
| Modifier `docs/`, `DECISIONS.md`, le code source | ❌ | Dev écrit `src/`/`tests/` ; les docs restent au fondateur |
| Lancer le typecheck | ✅ | `medical_dev_run typecheck` (Hub et Dev) ; réécrit `src/routeTree.gen.ts`, à déclarer au commit s'il change |
| Chercher dans la bibliothèque locale | ✅ | `medical_library_search` / `medical_library_open` : index texte de `E:\medecine` hors dépôt, lecture seule, citation fichier + page |
| Contrôler une preview locale | ✅ | `medical_preview_check` : HTTP loopback 127.0.0.1:8080/8081, statut, titre, texte attendu ; `screenshot: true` ajoute une capture Chromium et les erreurs console |
| Démarrer/arrêter le serveur de dev | ✅ | `medical_dev_server` : commande fixe, PID + logs, jamais un serveur non géré |
| Merger une PR sur ordre explicite | ✅ | `medical_git merge` : HEAD = PR, arbre propre, checks requis verts, `--match-head-commit` |
| Exécuter avec un sandbox partiel | ✅ | `allowPartialSandbox` accepte `partial` pour les runners fixes, avec `sandboxWarning` ; le confinement OS est moindre |
| Déployer | ❌ | humain |
| Publier une fiche | ❌ | CLI humaine + signature Ed25519 |
| Créer un preset, installer un bundle | ❌ | humain |

Conclusion : le Hub est autonome sur **analyser, vérifier, orchestrer, produire
des brouillons et livrer une branche**. Il ne l'est pas — et ne doit pas l'être —
sur le merge, le déploiement et la publication clinique. Un Hub qui signerait sa
propre revue supprimerait le seul contrôle indépendant du dispositif.

## 5. Le parcours contenu

1. **Hub médical** : `medical_hub_status`, choix de la fiche prioritaire.
2. **Atelier contenu** : lecture du standard, `medical_apply_fiche` pour écrire
   une seule fiche (revue forcée à pending), `medical_content_validate` puis
   `medical_security_scan`.
3. **Humain** : `node scripts/medical-review.mjs --file ... --reviewer ...`
   met à jour les champs de revue et signe l'enregistrement externe.
4. **QA médicale** : audit indépendant, `medical_publish_gate` (revue signée +
   hash).
5. **Livraison** : le Hub synchronise `main` (`sync`), crée une branche
   `medical-hub/*` depuis `origin/main` avec `medical_git`, commit les seuls
   fichiers déclarés, pousse la branche et ouvre une PR ; il lit ensuite
   `medical_git checks` (checks requis) et rapporte le statut réel. Sur ordre
   explicite du fondateur, et seulement si les checks requis sont verts, il
   merge avec `medical_git merge`.
6. **Humain** : `npm run content:check` et `npm test` restent les vérifications
   officielles ; la publication exige la signature humaine.

Le Hub peut déléguer à l'Atelier, au QA ou au Dev avec `medical_delegate`.
L'enfant est créé avec le preset cible et son guard. Une délégation Dev ne commit
rien : elle propose des diffs sous `src/` et `tests/`, que la QA relit en lecture
seule ; le Hub vérifie avec `medical_test_run` puis livre via `medical_git`.

## 6. État réel du corpus

Le premier scan, limité aux 20 premiers fichiers, avait trouvé 4 signaux :

- `asthme.json` : trois dosages chiffrés (prednisolone 40–50 mg, magnésium 2 g).
  **Corrigés** : molécules et voies conservées, dose et durée renvoyées au
  protocole local.
- `ascite.json` : citation « EM Consulte (Elsevier Masson) ». La règle interdit
  la **reproduction** des manuels, pas forcément leur citation. Le scan classe
  désormais Elsevier en **avertissement** avec la mention « vérifier qu'aucun
  texte/image n'est reproduit » ; le blocage automatique reste pour Radiopaedia,
  UWorld, Amboss et les URL placeholder.

Le scan complet du corpus est plus large : **255 valeurs de type dose**
(erreur) et **94 avertissements** — 69 seuils biologiques probables et 25
citations commerciales. Le tableau de bord 0.5.0 compte autrement : **par fiche
affectée**, pas par occurrence, ce qui explique l'écart avec les 26 fiches
`POSOLOGY_NUMBER` ci-dessous. Les 189 fiches sans posologie ont reçu les champs
structurels (PR #582) ; les **255 valeurs de dose restent intactes** et demandent
une relecture médicale. Le gate bloque fiche par fiche ; la dette reste visible
et ne peut pas être publiée. Les prochaines campagnes peuvent traiter les fiches
par priorité (éclampsie, hémorragies de la délivrance, état de choc,
polytraumatisme, tuberculose, VIH).

### Constat du 2026-12-01 — premier `medical_hub_status` (avant migration)

Mesuré sur 346 fiches (236 pathologies, 110 signes) :

- **215 fiches bloquées** sur 346 ; 109 en `PASS`, 22 en `PASS WITH FIXES`.
- 684 erreurs et 526 avertissements au total.
- Codes d'erreur par nombre de fiches : `DISCLAIMER` 214, `DOSAGE_POLICY` 214,
  `POSOLOGY_NUMBER` 26, `MINDMAP_ROOT` 1. Les deux premiers sont des champs
  obligatoires manquants (structurel, corrigeable par l'Atelier) ; le troisième
  est une donnée médicale qui exige une relecture humaine.
- Les six priorités d'AGENTS.md ont une fiche de pathologie, toutes en
  `needs-review` : aucune relecture humaine signée. `preeclampsie.json` (signes)
  recoupe la priorité éclampsie sans la remplacer.
- Aucune fiche `INVALID_JSON`. Aucune fiche `published` ou `reviewed` : tout le
  corpus est en `pending-medical-review` (340) ou sans champ de revue (6).

### Constat du 2026-12-01 — après migration des champs obligatoires (PR #582)

- **27 fiches bloquées** sur 346 (contre 215) ; 109 en `PASS`, **210** en
  `PASS WITH FIXES`.
- 306 erreurs : `POSOLOGY_NUMBER` 255 occurrences sur 26 fiches, puis
  `DISCLAIMER`/`DOSAGE_POLICY` sur les mêmes 25 fiches non migrées, et
  `MINDMAP_ROOT` sur 1 fiche.
- **189 fiches** ont reçu `disclaimer` et `dosagePolicy` (texte canonique,
  +2 lignes chacune, aucun contenu clinique touché).
- **25 fiches sont exclues volontairement** : elles contiennent une posologie
  chiffrée. Leur ajouter « Molécules citées sans posologies » rendrait le champ
  faux ; leur correction demande une relecture médicale. C'est le seul blocage
  restant qui ne soit pas mécanique.
- Les six priorités restent sans relecture humaine signée.

### Constat du 2026-12-01

- `embolie-pulmonaire.json` : `PASS` (0 erreur, 0 avertissement) après ajout de
  `redFlags[]` et renommage de la branche de carte mentale « Classer la gravité ».
  Les drapeaux rouges sont désormais **rendus en tête de fiche** par `FicheView`.
- `preeclampsie.json` : déclarée `BLOCK` par la QA du 2026-12-01 parce que le
  validateur appliquait le schéma *pathologie* à une fiche `signes`. Corrigé côté
  outil (`validateSigne`), la fiche valide en `PASS`.
- **Anomalie ouverte** : `preeclampsie.json` vit dans `private/content/signes/`
  mais porte un contenu de fiche complète (`redFlags`, `callouts`, `flashcards`,
  `mindmap`, `localAdaptations`, `editorial`). L'écran « Signes & syndromes » ne
  lit que le quiz (`disease`, `signs`, `clinicalCase`, `options`) : tout le reste
  est du **contenu mort à l'écran**. Le sortir de cette ornière demande soit une
  vraie fiche `pathologies/` avec `sections[]` (rédaction médicale à faire, pas
  un reformatage), soit un rendu dédié — décision de contenu, pas de code.

## 7. Configuration

Les presets pointent `allowedRoot` et `workspaceRoot` vers :

```text
C:/Users/Admin/.gemini/antigravity/scratch/grok-medical-app
```

Si le dépôt change de chemin, mets à jour **les deux** dans
`cordis.patch.yml`, puis réinstalle le bundle. Le guard refuse d'activer si la
racine n'existe pas. Le chemin doit être **absolu et natif** (`C:/…`) : un chemin
WSL (`/mnt/c/…`) ne résout pas sur Windows, le guard échoue à l'activation et les
huit presets tombent. Un test de `manifest.test.mjs` refuse désormais ce cas.

La bibliothèque locale est configurée séparément dans la row `medical-tools` du
Hub : `libraryRoot: 'E:/medecine-index'`. Cet index texte est produit hors dépôt
à partir des PDF de `E:\medecine` ; il n'est jamais commité et le guard du dépôt
ne le couvre pas (les outils `medical_library_*` le lisent en lecture seule).

Les runners `verification`, `git-runner` et `dev-runner` portent
`allowPartialSandbox: true`. Sans ce drapeau, un sandbox `partial` est refusé
(`DEV_SANDBOX_PARTIAL`, `TEST_SANDBOX_PARTIAL`, `GIT_SANDBOX_PARTIAL`) ; avec, le
runner s'exécute et ajoute un `sandboxWarning`. Le drapeau ne désactive ni le
guard, ni les chemins validés, ni les audits.

**Piège de mise à jour (constaté le 2026-12-01).** `plugin_manager install_bundle`
répond `already-installed`, et `remove_bundle` répond `bundle-in-use` tant que
des rows d'autres couches utilisent le bundle. Le patch du bundle est fusionné
dans `C:\Users\Admin\.dsh\profiles\desktop\cordis.patch.yml` (couche `insert`),
qui est la composition **réellement lue**. Pour livrer une modification : éditer
les deux fichiers (dépôt + profil), valider le YAML par
`node -e "require('js-yaml').load(fs.readFileSync(<profil>,'utf8'))"`, garder une
sauvegarde `cordis.patch.yml.bak-*`, puis vérifier dans **Plugins** que les huit
rows restent `active`. Une session déjà ouverte garde sa révision : un nouveau
Hub ne voit les nouveaux outils qu'après redémarrage.

## 8. Limites

- Guard applicatif dans le processus DSH, pas un sandbox OS.
- Audit append-only par convention, non signé cryptographiquement.
- La clé privée de revue est hors dépôt mais lisible par un agent standard avec
  accès complet ; les presets médicaux ne peuvent pas la lire. Sauvegarde
  chiffrée obligatoire ; perte de clé = plus de nouvelle revue signée.
- `web_search` reste un canal résiduel ; `web_fetch` est fortement restreint.
- Le preset Git lit maintenant le vrai dépôt
  (`status`/`diff`/`log`/`checks`) mais ne commit pas, ne pousse pas et ne merge
  pas. Le Hub seul peut `sync` (fetch + fast-forward), créer une branche et
  merger sur ordre explicite.
- La bibliothèque `E:\medecine` est indexée localement, **hors dépôt** : les PDF
  restent locaux et ne sont jamais commités. Les outils ne renvoient qu'un
  extrait borné ; le contenu est sous droits, usage local, reformulation
  obligatoire.
- Business utilise une allow-list d'hôtes commerciaux ; à ajuster.
- Dev peut écrire du code et des tests et exécuter des **fichiers de test
  explicites**, jamais `npm test`. Un fichier de test est du code : il peut écrire
  dans le dépôt sous le sandbox `workspace-write`. Relire le diff avant de lancer.
- Le Hub peut committer, pousser une branche `medical-hub/*`, ouvrir une PR et la
  merger sur ordre explicite après des checks verts. Il ne pousse jamais main et
  ne signe jamais une revue. Le déploiement et la publication restent humains.
- Le transport Git dépend du sandbox DSH et du credential helper local. Si le
  helper échoue et que `gh` est authentifié, `medical_git` retente le push avec
  le jeton gh en en-tête HTTP d'une seule requête, jamais journalisé ni stocké.
  Sinon il rapporte `GIT_PUSH_FAILED` / `GIT_GH_FAILED` sans prétendre avoir
  poussé.
- Les runners Dev et tests exigent un sandbox DSH ; par défaut ils refusent un
  sandbox absent ou partiel. Avec `allowPartialSandbox: true` (Hub, Dev, QA et
  Git), un sandbox `partial` est accepté et le résultat porte un
  `sandboxWarning`. C'est un compromis assumé sur un hôte qui ne peut pas
  confiner pleinement : les argv fixes et le guard restent, le confinement OS
  est plus faible.
- `medical_preview_check` seul ne lit que le HTML servi par loopback : il ne
  prouve ni le rendu visuel, ni l'exécution JavaScript. Avec `screenshot: true`,
  Chromium exécute la page et produit un PNG anonyme (session headless sans
  authentification) ; le Hub doit le lire avec `read_image` et citer les erreurs
  console/page. Chromium est une dépendance hôte
  (`npx playwright install chromium`) ou le Chrome système via
  `previewBrowserChannel: 'chrome'` (configuré sur cet hôte, car le CDN
  Playwright a bloqué le téléchargement) ; ce n'est pas une dépendance du bundle.
- `medical_dev_server` n'accepte qu'une commande fixe et un port : aucun argument
  arbitraire, aucun shell. Le processus est détaché du DSH (il survit à un
  redémarrage de l'interface) ; le PID et le journal sont sous
  `.dsh-medical-audit/` (rotation à 5 Mo). Un port qui répond sans PID géré est
  signalé `DEV_SERVER_PORT_BUSY`, jamais adopté ni tué.
- La dette de 255 valeurs de type dose / 94 avertissements n'est pas corrigée
  en masse.

## 9. Vérifications

```sh
node --check dsh-plugins/medical-studio/index.js
node --check dsh-plugins/medical-studio/dev-runner.js
node --check dsh-plugins/medical-studio/git-runner.js
node --check dsh-plugins/medical-studio/guard.js
node --check dsh-plugins/medical-studio/lib/dev-run.mjs
node --check dsh-plugins/medical-studio/lib/git-policy.mjs
node --check dsh-plugins/medical-studio/lib/git-run.mjs
node --check dsh-plugins/medical-studio/lib/library-index.mjs
node --check dsh-plugins/medical-studio/lib/preview-check.mjs
node --check dsh-plugins/medical-studio/lib/test-run.mjs
node --check dsh-plugins/medical-studio/lib/hub-status.mjs
node --check dsh-plugins/medical-studio/lib/reviews.mjs
node --check scripts/medical-review.mjs

# Sous le sandbox Windows, `node --test` échoue en spawn EPERM. Exécuter chaque
# fichier directement : node:test s'exécute alors dans le processus courant.
node dsh-plugins/medical-studio/test/paths.test.mjs
node dsh-plugins/medical-studio/test/guard.test.mjs
node dsh-plugins/medical-studio/test/guard-dev.test.mjs
node dsh-plugins/medical-studio/test/validate.test.mjs
node dsh-plugins/medical-studio/test/security.test.mjs
node dsh-plugins/medical-studio/test/reviews.test.mjs
node dsh-plugins/medical-studio/test/gate.test.mjs
node dsh-plugins/medical-studio/test/apply.test.mjs
node dsh-plugins/medical-studio/test/hub.test.mjs
node dsh-plugins/medical-studio/test/dev-run.test.mjs
node dsh-plugins/medical-studio/test/manifest.test.mjs
node dsh-plugins/medical-studio/test/hub-status.test.mjs
node dsh-plugins/medical-studio/test/git.test.mjs
node dsh-plugins/medical-studio/test/test-run.test.mjs
node dsh-plugins/medical-studio/test/library-index.test.mjs
node dsh-plugins/medical-studio/test/preview-check.test.mjs
node dsh-plugins/medical-studio/test/dev-server.test.mjs
```

`node --test` en une passe est plus rapide mais **échoue sous le sandbox DSH
Windows** (`spawn EPERM`) ; le runner de tests du bundle utilise donc
`--test-isolation=none`. Les commandes ci-dessus ont été vérifiées, 115 tests au
vert le 2026-12-01.

Le gate ne remplace ni `npm run content:check`, ni `npm test`, ni la relecture
médicale humaine. `npm test` n'est jamais lancé par les presets.
