# Audit qualité produit — 25 décembre 2026

## Statut et périmètre

Audit statique en lecture seule du dépôt `main` (HEAD observé : `35f3fd907225ee1b0bb25feb2c856d9deef66823`). Périmètre : parcours d'apprentissage, qualité/validation du contenu médical, QA automatisée, gouvernance documentaire et backlog ouvert.

Cet audit examine le code et les documents accessibles sur GitHub. Il ne constitue pas une exécution locale de `npm test`, `content:check`, `typecheck`, Playwright ou un test visuel réel de l'application. Les constats de couverture sont donc des constats statiques ; ils devront être confirmés par exécution sur un environnement de test.

Hors périmètre : paiement, checkout, commandes, webhooks et livraison de licences.

## Synthèse exécutive

Le produit dispose d'une base technique déjà substantielle : parcours, répétition espacée, cas cliniques, fiches, signes & syndromes, examen blanc, suivi de progression et smokes mobiles. Les principaux risques qualité ne sont plus l'absence d'outils, mais :

1. la validation médicale humaine du corpus, qui reste entièrement en attente ;
2. la couverture E2E des parcours pédagogiques qui ne couvre pas encore toutes les surfaces d'apprentissage ;
3. une incohérence dans le contrôle automatique de présence des sources ;
4. des documents de gouvernance et de validation clinique qui ne reflètent plus l'état réel du dépôt.

## Constats classés

### P1 — Le corpus médical n'a pas encore de revue humaine signée

**Preuve observée :** `docs/clinical-review-manifest.json` recense 346 fiches (236 pathologies et 110 signes), toutes avec `reviewStatus: pending-medical-review`, aucune avec revue humaine signée. Le manifeste indique 0 erreur et 0 avertissement de validation structurelle.

**Impact produit :** un PASS automatisé valide une structure et des règles éditoriales ; il ne garantit pas l'exactitude clinique, l'actualité des recommandations, ni l'adéquation des conduites à tenir. L'absence de revue signée sur l'ensemble du corpus constitue un risque majeur de crédibilité et de sécurité pédagogique.

**Action recommandée :**
- maintenir explicitement le statut « en attente de revue médicale » ;
- organiser une revue humaine priorisée P0, puis P1, avec sources officielles et date de vérification ;
- ne jamais transformer un PASS technique en statut « validé médicalement ».

**Critère d'acceptation :** chaque fiche revue possède une preuve humaine traçable, liée au hash exact du contenu ; les fiches non relues restent clairement identifiées.

### P1 — Le contrôle de présence des sources utilise un champ incompatible avec le schéma de fiche

**Preuve observée :** `scripts/content-quality-check.mjs` n'effectue son contrôle « sources obligatoires » que si `obj.status` est truthy (lignes 62–69). Or le standard de fiche et les tests d'intégrité définissent les fiches pathologies avec `kind: pathology` et `reviewStatus`, pas avec `status` comme discriminant de type.

**Impact produit :** des fiches au schéma canonique peuvent échapper à ce contrôle précis de présence des sources. D'autres contrôles et le validateur Medical Studio existent, mais le script `content:check` ne doit pas annoncer une garantie plus large que ce qu'il contrôle effectivement.

**Action recommandée :** faire détecter le type de fiche à partir du schéma (`kind` / type de contenu) et tester explicitement les cas pathologie, signe, deck et fichier JSON non médical. Ne pas se limiter à remplacer un nom de champ sans vérifier les contrats historiques.

**Critère d'acceptation :** une fiche pathologie ou signe sans source échoue au contrôle ; un objet JSON qui n'est pas une fiche médicale n'est pas classé à tort comme tel ; tests de non-régression dédiés.

### P1 — Les parcours E2E ne couvrent pas toutes les surfaces d'apprentissage

**Preuve observée :**
- `scripts/mobile-critical-journey-smoke.mjs` couvre l'onboarding, le parcours, une session de Deck/QCM, la revue du jour, le profil et la restauration après reconnexion.
- `scripts/mobile-ui-smoke.mjs` mesure 12 routes publiques / principales à 320, 360 et 390 px, mais ne liste pas les routes détaillées de fiche pathologie, de fiche signe, de cas individuel ou d'examen.
- Les routes existent notamment sous `/pathologie/$slug`, `/signes`, `/cas/$caseId`, `/examen` et `/examen-clinique`.

**Impact produit :** une CI verte ne démontre pas que les principales expériences pédagogiques fonctionnent de bout en bout, en particulier la lecture d'une fiche, l'entraînement des signes, la résolution d'un cas clinique et l'examen blanc sur mobile.

**Action recommandée :** ajouter progressivement des parcours E2E ciblés, avec données de test stables : ouvrir une fiche et changer de vue (fiche/flashcards/mindmap), lire et entraîner un signe, poursuivre un cas clinique jusqu'au bilan, commencer et terminer un examen blanc. Vérifier les états de chargement, erreur/réessai et accès verrouillé sans contourner les contrôles d'accès.

**Critère d'acceptation :** chaque surface possède au moins un scénario de succès et un scénario de récupération ; aucun écran ne doit afficher un faux état vide pendant le chargement.

### P1 — Instructions de contribution contradictoires avec la protection de main

**Preuve observée :** la branche `main` est protégée sur GitHub. Pourtant, `AGENTS.md` et `docs/AGENT-ONBOARDING.md` contiennent des consignes génériques ou anciennes qui décrivent un environnement de sandbox sans rapport avec le produit et/ou demandent un push direct sur `main`.

**Impact produit :** les agents et contributeurs peuvent suivre des instructions contradictoires, tenter une écriture interdite ou confondre les règles de l'environnement de génération avec les règles du dépôt Optimus.

**Action recommandée :** séparer clairement les instructions spécifiques au dépôt des instructions de plateforme ; documenter le workflow réel : branche dédiée, tests, PR, checks requis, revue et fusion selon les protections GitHub. Ne jamais contourner ces protections.

**Critère d'acceptation :** un nouvel agent peut identifier sans ambiguïté le dépôt, les commandes, les chemins protégés, les tests requis et le processus PR ; aucune instruction ne demande de pousser directement sur une branche protégée.

### P2 — Le dossier de revue clinique est périmé

**Preuve observée :** `docs/CLINICAL-REVIEW-PACK.md` affirme encore que la PR #678 est ouverte et que le corpus présente 402 avertissements. GitHub indique que #678 est fusionnée depuis le 15 décembre ; le manifeste actuel indique 0 erreur et 0 avertissement, avec une répartition P0=7, P1=85, P2=145, P3=109.

**Impact produit :** les relecteurs humains peuvent travailler à partir de chiffres, priorités ou instructions qui ne correspondent plus au corpus.

**Action recommandée :** régénérer le dossier depuis le manifeste courant et ajouter une date de mesure ainsi que le SHA de référence.

**Critère d'acceptation :** les totaux, priorités et états de PR cités dans le dossier correspondent au manifeste et à GitHub au moment de sa mise à jour.

### P2 — Version et date de validation clinique non actualisées

**Preuve observée :** `src/content/medical-version.ts` expose `v2026.10-Mada` et une date de registre au 8 octobre 2026 ; `docs/CLINICAL-VALIDATION.md` indique un protocole mis à jour le 15 octobre 2026.

**Impact produit :** l'utilisateur ne peut pas savoir clairement si les mises à jour structurelles de décembre correspondent à une nouvelle révision médicale. Une date technique de mise à jour ne doit toutefois pas être présentée comme une date de validation clinique.

**Action recommandée :** distinguer explicitement version applicative, date de mise à jour éditoriale et date de dernière revue médicale signée. N'incrémenter la version médicale qu'après un cycle de revue humaine documenté.

**Critère d'acceptation :** la page de validation, le registre et la version affichée expliquent la même chronologie, sans suggérer une revue clinique qui n'a pas eu lieu.

### P2 — Backlog contenu historique à revalider

**Preuve observée :** l'issue #636 du 8 décembre est toujours ouverte et recense notamment des trous possibles dans la numérotation du programme, des doublons entre pathologies et signes, une couverture incomplète de certains chapitres, des incohérences d'étiquettes de spécialité et des crédits d'images à vérifier.

**Impact produit :** risque de couverture trompeuse du programme, de contenus redondants et de métadonnées incohérentes.

**Action recommandée :** reprendre chaque point de l'issue #636 et le classer « confirmé », « corrigé depuis », « non reproduit » ou « décision éditoriale requise ». Vérifier le référentiel officiel avant de modifier la numérotation.

**Critère d'acceptation :** aucun point de l'issue ne reste sans verdict documenté ; les changements de programme sont adossés à une source officielle.

## Points positifs à préserver

- Les fiches pathologies sont isolées dans `private/content/pathologies/` et leur chargement passe par un mécanisme d'accès protégé.
- Le manifeste de revue clinique est déterministe et lié au SHA-256 du contenu.
- Le gate de publication exige une revue humaine signée ; l'automatisation ne peut pas s'attribuer cette signature.
- Les smokes mobiles vérifient plusieurs largeurs d'écran et le parcours critique inclut une restauration après reconnexion.
- Les états de chargement et d'erreur sont explicitement traités sur plusieurs surfaces, notamment les cas cliniques et les signes.

## Plan d'action proposé

1. **Corriger les garde-fous et la gouvernance** : champ discriminant du contrôle de sources, instructions agents, synchronisation des documents de revue.
2. **Étendre les tests E2E pédagogiques** : fiche, signes, cas clinique et examen blanc.
3. **Exécuter la QA complète** sur la branche de travail : `npm test`, `npm run content:check`, `npm run typecheck`, `npm run lint`, `npm run qa:mobile` et `npm run qa:mobile:built` selon les prérequis.
4. **Lancer la revue médicale humaine P0/P1**, sans modifier les statuts de revue par automatisation.
5. **Reprendre l'issue #636** pour clôturer les anomalies de programme et de cohérence éditoriale.

## Sources GitHub consultées

- [AGENTS.md](../blob/main/AGENTS.md)
- [docs/AGENT-ONBOARDING.md](AGENT-ONBOARDING.md)
- [docs/STANDARD-FICHES-COMPLET.md](STANDARD-FICHES-COMPLET.md)
- [docs/CLINICAL-VALIDATION.md](CLINICAL-VALIDATION.md)
- [docs/CLINICAL-REVIEW-PACK.md](CLINICAL-REVIEW-PACK.md)
- [docs/clinical-review-manifest.json](clinical-review-manifest.json)
- [scripts/content-quality-check.mjs](../blob/main/scripts/content-quality-check.mjs)
- [scripts/mobile-ui-smoke.mjs](../blob/main/scripts/mobile-ui-smoke.mjs)
- [scripts/mobile-critical-journey-smoke.mjs](../blob/main/scripts/mobile-critical-journey-smoke.mjs)
- [Issue #636](https://github.com/TOKYO203/grok-medical-app/issues/636)
- [PR #678](https://github.com/TOKYO203/grok-medical-app/pull/678)
