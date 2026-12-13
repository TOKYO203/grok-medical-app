# Hub médical — mode d'emploi

Le Hub médical est le preset DSH `medical-hub` du Medical Studio d'Optimus. Il
diagnostique le corpus, consulte la bibliothèque locale et le web, délègue aux
agents spécialisés, vérifie ce qu'il avance, et livre son travail sur une branche
Git. Il ne publie jamais de contenu médical et ne merge que sur ordre explicite.

## 1. Avant de commencer

1. Quitte puis relance DSH (le Host garde l'ancienne révision des presets en
   mémoire).
2. Ouvre une **nouvelle session** et choisis le preset **Hub médical**.
3. Vérifie que le dépôt est sur `main` et à jour. Le Hub sait le faire :
   `medical_git sync`.

Une session déjà ouverte garde le preset chargé au moment de sa création.

## 2. Premier message

Le Hub commence par mesurer, pas par supposer. Si tu écris simplement
« bonjour » ou « où en est-on ? », il lance `medical_hub_status` et répond en
cinq lignes : total de fiches, fiches bloquées, blocages dominants, état des six
priorités, trois actions proposées.

Exemples de demandes :

| Tu écris | Il fait |
|---|---|
| « Où en est le corpus ? » | Tableau de bord complet, pas un comptage à la main |
| « Audite la fiche éclampsie » | Validation, scan sécurité, gate, verdict PASS/BLOCK |
| « Corrige les champs manquants de la fiche X » | Délègue à l'Atelier, puis relit le résultat |
| « Corrige le bug de calcul du score » | Délègue à Dev, lance les tests concernés, livre |
| « Prépare une livraison » | `sync`, branche `medical-hub/*`, commit, push, PR, `checks` |
| « Cherche dans mes cours » | `medical_library_search` sur `E:\medecine`, puis `medical_library_open` page par page |
| « Que peux-tu faire ? » | Liste ses huit presets, ses quinze outils et ses limites |

## 3. Ce qu'il sait faire

### 3.1 État du corpus

`medical_hub_status` valide les 346 fiches en une passe avec le même schéma et la
même politique que la QA, puis rend :

- `corpus` : total, pathologies, signes, répartition par `reviewStatus` ;
- `triage` : fiches bloquées triées, codes d'erreur par fiche, nombre d'erreurs ;
- `priorities` : couverture des six priorités d'AGENTS.md (`missing`, `blocked`,
  `needs-review`, `partial`, `ok`) ;
- `nextActions` : les actions bornées, priorités d'abord.

Un code est un **constat automatique**, pas un diagnostic : `DISCLAIMER` et
`DOSAGE_POLICY` sont structurels ; `POSOLOGY_NUMBER` est une donnée médicale.

### 3.2 Auditer une fiche

`medical_content_validate`, `medical_security_scan` et `medical_publish_gate`
donnent le verdict et les preuves. Le gate exige une revue humaine **signée** :
le Hub peut le constater, jamais le produire.

### 3.3 Écrire ou corriger une fiche

Le Hub n'a pas `write`/`edit`. Il délègue à l'**Atelier contenu** avec
`medical_delegate (target content)`. L'Atelier écrit une fiche à la fois via
`medical_apply_fiche`, qui force `reviewStatus: pending-medical-review` et
`reviewedBy: null`. La relecture humaine reste obligatoire.

### 3.4 Auditer en lecture seule

Délégation `target qa` : audit indépendant, verdict PASS, PASS WITH FIXES ou
BLOCK, sans modification. La QA reçoit aussi le tableau de bord.

### 3.5 Développer et tester

Délégation `target dev` : objectif, chemins attendus et critères d'acceptation
vérifiables. Dev écrit sous `src/` et `tests/`. Sur une mission **auth /
paiements / cloud explicitement autorisée**, il peut aussi écrire
`src/lib/auth`, `src/lib/security`, `src/lib/checkout`, `src/lib/cloud` et
`src/server` ; l'ECG, l'auscultation, les données de contenu et les calculateurs
restent protégés. Il ne touche jamais aux secrets, `.env`, clés, migrations
appliquées ou prix sans source. Le Hub lance ensuite le typecheck, le lint et des
tests explicites sur les fichiers concernés.

### 3.6 Livrer

`medical_git` expose dix actions bornées :

| Action | Effet | Rails |
|---|---|---|
| `status` / `diff` / `log` | lire le dépôt | lecture seule |
| `checks` | lire la CI de la PR | checks requis d'abord |
| `sync` | `fetch` + fast-forward de `main` | jamais de force |
| `branch` | créer `medical-hub/*` | part de `origin/main` par défaut |
| `commit` | committer des fichiers déclarés | secrets, index hors périmètre et lint contenu refusés |
| `push` | pousser la branche courante | jamais `main`, jamais de force |
| `pr` | ouvrir la PR vers `main` | — |
| `merge` | merger la PR sur ordre explicite | HEAD = PR, arbre propre, checks requis verts, `--match-head-commit` |

Le workflow complet :

```text
sync → branch → commit → push → pr → checks → (tu dis « merge ») → merge
```

## 4. La bibliothèque locale

`E:\medecine` contient 439 PDF (objectifs diagnostiques, conférences). Le Hub ne
lit pas les PDF directement : un index texte a été extrait **hors dépôt** dans
`E:\medecine-index\` (page par page). Deux outils :

- `medical_library_search` : cherche un sujet, renvoie les pages classées avec
  fichier, page, score et extrait borné ;
- `medical_library_open` : ouvre une page précise et donne le chemin du PDF.

La bibliothèque est sous droits et reste locale : le Hub cite le fichier et la
page, reformule, et ne recopie jamais dans une fiche. Les PDF et l'index ne sont
jamais commités.

Pour reconstruire l'index (nouveaux PDF) :
`python scripts/build-medical-library-index.py` avec `pypdf` et `cryptography`
installés ; `MEDICAL_LIBRARY_SOURCE` et `MEDICAL_LIBRARY_OUTPUT` changent les
chemins par défaut.

## 5. Vérifier une preview locale

Quand tu donnes une URL `localhost` — par exemple
`http://localhost:8080/pathologie/eclampsie?vue=fiche` — le Hub utilise
`medical_preview_check` :

- port `8080` (dev) ou `8081` (artefact) ;
- chemin, query string comprise ;
- texte attendu optionnel.

Il renvoie le statut HTTP, le titre et si le texte apparaît dans le HTML servi.
**Sans capture, il n'exécute pas le JavaScript** : une page rendue côté client
peut répondre `200` sans contenir la fiche. Avec `screenshot: true`, le Hub lance
Chromium, écrit un PNG sous `.dsh-medical-audit/`, rapporte les erreurs
console/page et lit l'image avec `read_image`. La capture est une session
**anonyme** : elle ne partage ni ta connexion ni ton état client. Le Hub doit
dire ce qu'il a observé et ce qu'il n'a pas vérifié.

```text
Vérifie http://localhost:8080/pathologie/eclampsie?vue=fiche avec le texte « Éclampsie ».
```

### Démarrer le serveur de dev

`medical_dev_server` gère un seul processus, avec une commande fixe :

| Action | Effet |
|---|---|
| `start` | lance le serveur sur le port demandé (8080 par défaut), attend qu'il réponde |
| `status` | PID, port, disponibilité HTTP, uptime, dernières lignes du journal |
| `stop` | arrête l'arbre de processus qu'il a démarré |

Le PID et le journal sont sous `.dsh-medical-audit/` (`dev-server.json`,
`dev-server.log`, rotation à 5 Mo). Un serveur qui répond sans PID géré est
signalé `DEV_SERVER_PORT_BUSY` : le Hub ne l'adopte pas et ne le tue pas.

```text
Démarre le serveur de dev, vérifie qu'il répond, puis capture la page.
```

## 6. Ce qu'il refuse — et pourquoi

| Refus | Raison |
|---|---|
| Merger sans les checks requis verts, avec un arbre sale ou un HEAD différent | l'outil refuse ; la fusion autonome exige les 4 contrôles requis et `--match-head-commit` |
| Pousser `main`/`master`, forcer | `main` déploie le Worker ; la protection exige une PR |
| Publier ou signer une fiche | le gate exige une signature Ed25519 que le Hub ne peut pas produire |
| Écrire une fiche ou un fichier | pas de `write`/`edit` ; l'Atelier écrit, la revue humaine valide |
| Modifier un secret, `.env`, une clé, une migration appliquée | même sur mission auth/paiements/cloud, ces éléments restent hors périmètre |
| Shell, `npm test` complet | aucune commande arbitraire ; la CI lance la suite complète |
| Correction de masse sans accord | une migration de 189 fiches a été faite par script, pas par le Hub |

## 7. Lire son rapport

Un rapport de Hub contient normalement : le constat chiffré, les délégations
avec leur `childId`, les tests **réellement** lancés (ou « aucun »), le hash du
commit, l'URL de la PR, le statut `checks` (`green`, `pending`, `red`) et les
blocages. S'il dit « non exécuté », c'est qu'il ne l'a pas exécuté.

## 8. Trois scénarios concrets

### « Où en est le corpus ? »

1. `medical_hub_status` ;
2. réponse : 27 fiches bloquées, 25 posologies, 1 carte mentale, 210 PASS WITH
   FIXES, priorités toutes sans relecture signée ;
3. trois actions : traiter les posologies (médecin), corriger la carte mentale,
   faire signer une priorité.

### « Cherche dans mes cours : éclampsie et sulfate de magnésium »

1. `medical_library_search` avec la question ;
2. le Hub lit les meilleures pages (`medical_library_open`) ;
3. il répond avec le fichier, la page et une reformulation ;
4. il peut ensuite confronter à `web_search` ou aux fiches du corpus.

### « Corrige la fiche asthme »

1. lecture de la fiche et du standard ;
2. délégation `content` d'une seule fiche ;
3. `medical_content_validate` + `medical_security_scan` ;
4. rapport : chemin, verdict, points à faire relire ;
5. le fondateur lance `scripts/medical-review.mjs` pour signer.

### « Corrige le bug du score et livre »

1. délégation `dev` avec critères d'acceptation ;
2. `medical_test_run` sur les tests nommés ;
3. `medical_git sync` puis `branch medical-hub/fix-score` ;
4. `commit` des seuls fichiers déclarés, `push`, `pr` ;
5. `checks` : le Hub rapporte le statut réel. Si tu réponds « merge » et que les
   checks requis sont verts, il merge ; sinon il attend.

## 9. Sécurité et limites

- Le guard est une politique applicative DSH, pas un sandbox OS.
- Les tests explicites exécutent du code : le sandbox limite les effets, il ne
  rend pas un test inoffensif.
- Un sandbox `partial` est accepté quand `allowPartialSandbox` est activé ; le
  Hub doit citer le `sandboxWarning` et ne jamais prétendre à un confinement
  complet. C'est un compromis explicite de cet hôte Windows.
- `medical_preview_check` lit le HTML servi par loopback ; il ne prouve ni le
  rendu visuel, ni l'exécution JavaScript, ni la compilation du bundle.
- `medical_dev_server` ne lance qu'une commande fixe et un port, sans shell ni
  argument arbitraire ; le processus est détaché et survit à un redémarrage de
  l'interface (le PID permet de l'arrêter ensuite).
- Le push utilise le credential helper local ; si le sandbox le bloque, il
  retente une fois avec le jeton `gh` en en-tête HTTP, sans le journaliser.
- `main` est protégée : PR obligatoire, quatre checks requis, branche à jour,
  force et suppression refusés, admins soumis.
- Vercel et le CodeQL legacy échouent parfois hors périmètre requis ; ce n'est
  pas un blocage de merge (voir `docs/DECISIONS.md`, REL-2).
- La bibliothèque est un index local de PDF sous droits, hors dépôt : usage
  d'étude, citation obligatoire, aucune reproduction dans les fiches.
- Le Hub ne remplace ni la relecture médicale, ni `npm test`, ni
  `npm run content:check`.

## 10. Dépannage

| Symptôme | Cause probable | Action |
|---|---|---|
| Les nouveaux outils n'apparaissent pas | DSH n'a pas redémarré | quitter, relancer, nouvelle session |
| `GIT_PUSH_FAILED` | credential helper bloqué et `gh` non authentifié | `gh auth login`, puis réessayer |
| PR bloquée « branch is behind » | `main` a avancé | `medical_git sync`, puis mettre à jour la branche |
| `checks` reste `red` | Vercel/CodeQL legacy | vérifier les checks requis (`--required`) |
| « non exécuté » | le Hub n'a pas de preuve | demander la commande ou la délégation correspondante |
| `LIBRARY_INDEX_MISSING` | l'index `E:\medecine-index` a été déplacé ou supprimé | reconstruire l'index ou corriger `libraryRoot` |
| `DEV_SANDBOX_PARTIAL` / `TEST_SANDBOX_PARTIAL` / `GIT_SANDBOX_PARTIAL` | sandbox partiel non autorisé | vérifier `allowPartialSandbox: true` dans la row du runner, puis redémarrer |
| `PREVIEW_UNREACHABLE` | serveur local arrêté ou mauvais port | démarrer `npm run dev` (8080) ou la preview (8081) |
| `DEV_SERVER_PORT_BUSY` | un serveur non géré répond sur ce port | l'utiliser tel quel, ou le fermer avant `medical_dev_server start` |
| `DEV_SERVER_EXITED` | le serveur s'est arrêté au démarrage | lire `logPath` et corriger la cause |
| `PREVIEW_PATH_INVALID` | chemin sans `/`, avec `..` ou `//` | fournir un chemin absolu simple |

## 11. Références

- `docs/MEDICAL-STUDIO.md` — architecture, outils, sécurité, état du corpus.
- `docs/DECISIONS.md` — décisions MS-*, OPS-*, REL-*.
- `docs/STANDARD-FICHES-COMPLET.md` — cahier des charges des fiches.
- `docs/MISSION-INTERNATIONAL.md` — priorités produit.
