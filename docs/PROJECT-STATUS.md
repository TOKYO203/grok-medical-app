# Optimus — état du projet

> Tableau de bord opérationnel vivant. Il centralise les travaux réalisés, les PR, les SHA testés, les limites connues et les prochaines actions. Mettre à jour à chaque lot significatif.
>
> **Dernière mise à jour : 2026-12-26**  
> **Dépôt :** `TOKYO203/grok-medical-app`  
> **Production :** Cloudflare Worker — https://optimus.carabin.workers.dev  
> **Règle de livraison :** aucune fusion ni aucun déploiement automatique par ce tableau de bord. Les contrôles automatisés ne remplacent ni la revue humaine du code ni la validation médicale.

## 1. Synthèse exécutive

| Domaine | État | Commentaire |
|---|---|---|
| Fondations techniques et sécurité | En consolidation | Des correctifs sont livrés ; les frontières HTTP Premium doivent être testées sur les routes réelles. |
| Qualité éditoriale et pédagogique | En progression | Le pilote « Douleur thoracique » reste à finaliser avant revue médicale. |
| Validation médicale humaine | À organiser | L'audit #702 a identifié 346 fiches en attente de revue : 236 pathologies et 110 signes. |
| UX et parcours produit | En progression | Plusieurs corrections ciblées sont intégrées ; les tests transversaux et mobiles restent à renforcer. |
| Illustrations et licences | En progression | Les crédits ont été améliorés ; poursuivre la vérification des attributions et des licences. |
| Documentation et traçabilité | En progression | `docs/DECISIONS.md`, `docs/AGENT-HANDOFF.md` et ce tableau de bord sont les références de suivi. |

## 2. Travaux fusionnés dans main

| PR | Sujet | Portée |
|---|---|---|
| #699 | Relais inter-agents et standard de pré-revue | Fusionnée ; fournit les règles de coordination, le handoff et le standard qualité. |
| #710 | Pack de revue clinique | Fusionnée ; prépare la revue humaine, sans valider médicalement les fiches. |
| #715 | Normalisation des spécialités neurologie/urgences | Fusionnée. |
| #716 | Réconciliation des crédits d'illustrations | Fusionnée. |
| #718 | Sélection du cas suivant selon la spécialité canonique | Fusionnée. |
| #720 | Couverture chirurgie viscérale et crédits d'illustrations | Fusionnée. |

### Décisions et lots documentés

- **BUG-1 (2026-12-16)** : sécurisation du rendu des démarches lorsque les étapes Premium ne sont pas chargées ; état de récupération en cas d'échec.
- **BUG-2 (2026-12-16)** : normalisation de `verificationNotes` dans 122 fiches de nosographie ; journal de contrôle du rendu des 366 pages.
- **CAT-1 (2026-12-26)** : harmonisation des spécialités de 16 decks neurologie/urgences.
- **UX-IMG-2 (2026-12-26)** : traçabilité des licences et attributions du livre Signes.
- **UX-CASE-1 (2026-12-26)** : sélection du cas suivant à partir de la spécialité canonique.
- **SEC-CONTENT-1 (2026-12-26)** : description du manifeste public alignée sur le stockage privé et la livraison protégée.
- **DOC-STATUS-1 (2026-12-26)** : création du tableau de bord et ajout de sa lecture obligatoire dans les consignes agents.

Détails et motifs : `docs/DECISIONS.md`.

## 3. PR ouvertes et preuves de validation

### PR #739 — manifeste de nosographie et tableau de bord (remplace #725, #722 et #713)

- URL : https://github.com/TOKYO203/grok-medical-app/pull/739
- Branche : `docs/project-status-and-handoff-20261226`
- Base de création : `main` à `21cceacd18d3fe6d8c12faeba727a6c261092faa`.
- HEAD validé avant cette dernière actualisation : `bb529e5e1daa4f679d7da509c560dc27fea4ea7e` ; CI, Security, E2E et build Cloudflare réussis sur ce SHA.
- Cette actualisation consigne #741 (audit qualité), #742 (Premium HTTP), #743 (hydratation/récupération mobile) et #744 (retrait des photos inutilisées). Le nouveau commit documentaire doit être revalidé sur son SHA exact.
- Périmètre : description du manifeste, test de non-régression, décision SEC-CONTENT-1, tableau de bord, handoff inter-agents et journal des décisions.
- Aucun changement de route d'accès Premium, de contenu médical ou de paiement.
- PR #739 ouverte en brouillon, non fusionnée ; revue humaine du code différée jusqu'à la fin des travaux internes. Aucune validation médicale n'est revendiquée.
- L'ancienne PR #722 est fermée comme supersédée après conflit avec l'évolution de `docs/AGENT-ONBOARDING.md` intégrée par #699. Elle n'a pas été fusionnée.

### PR #741 — audit qualité produit synchronisé sur main

- URL : https://github.com/TOKYO203/grok-medical-app/pull/741
- Branche : `docs/product-quality-audit-current-main-20261226`
- HEAD validé : `d010d5b4a9e0ffeb57b4962e9cf8aaa5a34e8643` ; CI, Security, build Cloudflare et E2E Playwright réussis.
- Reconstruit l'audit #702 depuis le `main` courant, avec les suivis #732 et #737–#744 actualisés : consolidation Premium, hydratation/récupération mobile et retrait des photos inutilisées.
- Maintient les 346 fiches en attente de revue médicale signée et distingue corrections automatisées, preuves de sources et validation clinique.
- PR #702 fermée comme remplacée, sans fusion. #741 reste en brouillon, non fusionnée.

### PR #721 — actualisation des dépendances npm

- URL : https://github.com/TOKYO203/grok-medical-app/pull/721
- HEAD : `c60cc5d0a186a9fce57f1f45871329a919f18bbc`
- Actualise 46 paquets mineurs/patch dans `package.json` et `package-lock.json`, sans changement applicatif.
- CI, Security et E2E Playwright : réussis ; PR mergeable=true malgré une base historique plus ancienne. Aucune fusion automatique ; conserver cette PR dans la revue technique finale.

### PR #724 — validation des sources sur les fiches canoniques (remplace #705)

- URL : https://github.com/TOKYO203/grok-medical-app/pull/724
- Branche : `fix/content-quality-canonical-source-check-20261226`
- HEAD validé : `ca649c2ea2092f27a6f41766be7ab50d4518bf44`
- Le validateur reconnaît les fiches canoniques par `kind === "pathology" || kind === "sign"`, et non par l'ancien champ `status`.
- Tests de fixtures : pathologies, signes, fiche sourcée et JSON non-fiche.
- Test d'intégration : exécution du validateur sur le corpus réel `private/content/pathologies` et `private/content/signes`.

**Contrôles réussis sur `ca649c2` :**
- `npm test`, y compris le corpus réel : réussi.
- Typecheck, lint et build Cloudflare : réussis.
- Security : CodeQL, audit des dépendances et secret scan : réussis.
- E2E Playwright : réussi (run `51933978237`).
- PR #705 fermée comme supersédée ; aucun commit de #705 fusionné.
- La présence d'une source ne prouve pas son autorité, son actualité ni l'étayage de chaque affirmation. Une revue médicale reste nécessaire.

### PR #742 — consolidation des tests HTTP Premium (remplace #723 et #726)

- URL : https://github.com/TOKYO203/grok-medical-app/pull/742
- Branche : `test/premium-http-boundaries-current-main-20261226`
- HEAD validé : `45b74e8bebcb9aede2d6216596de97edee8c938f` ; CI, tests, typecheck, lint, build Cloudflare, Security et E2E Playwright réussis.
- Réunit le handler HTTP de réponse QCM Premium et le handler HTTP de contenu protégé : jetons/cookies, 401/503, cache privé, quota, limite de corps 4 KiB en octets UTF-8, absence de lecture avant authentification et retrait des réponses/explications côté client.
- Résout le chevauchement des deux anciennes PR sur `scripts/quiz-answer.test.mjs` : garde les tests POST réels de #723 et adapte le contrat GET à l'extraction du handler de #726.
- #723 et #726 fermées comme remplacées, sans fusion séparée. PR #742 en brouillon, non fusionnée.

### PR #728 — correction du double rendu de l'objectif (remplace #703)

- URL : https://github.com/TOKYO203/grok-medical-app/pull/728
- HEAD : `e3e5bf90df1ff2534abc9efd76a91b8d134e0648`
- Le premier test CI a détecté deux occurrences réelles de `{content.objective}` dans `FicheView`. Le second encadré a été supprimé ; le premier est conservé.
- Test de non-régression : exactement une interpolation JSX de `content.objective`.
- CI, typecheck, lint, build Cloudflare, Security, E2E et Netlify Preview : réussis sur ce HEAD.
- L'ancienne PR #703 est fermée sans fusion. Aucune revue de code enregistrée.

### PR #732 — finalisation éditoriale et audit source–affirmation du pilote « Douleur thoracique » (remplace #729 et #708)

- URL : https://github.com/TOKYO203/grok-medical-app/pull/732
- HEAD validé : `2cd3554a3e83e28f1a93044ee5dcd3835281e51d` ; CI, Security, build Cloudflare et E2E Playwright réussis sur ce SHA.
- Reprend le nettoyage éditorial et les sources de #729 ; ajoute les corrections des formulations à risque (troponines, antithrombotiques, EP, pneumothorax, imagerie, tuberculose).
- Ajoute un audit source–affirmation avec localisateurs précis : Fifth Universal Definition 2026, ACC/AHA ACS 2025, ACC/AHA aorte 2022, ESC/ERS EP 2019, NICE NG39, ESC myocardite/péricardite 2025, WSES 2019 et OMS TB.
- Actualisation PE 2026 : ajoute la recommandation multisociétés AHA/ACC (DOI `10.1161/CIR.0000000000001415`), les D-dimères ajustés à l'âge et l'algorithme YEARS ; ESC/ERS 2019 reste une référence européenne complémentaire. Le référentiel principal et la faisabilité locale restent à arbitrer par les médecins.
- Ajoute un test de non-régression du contenu et met à jour le test éditorial pour distinguer les six red flags.
- CI : tests, typecheck, lint et build Cloudflare réussis. Security : CodeQL, audit dépendances et secret scan réussis. E2E Playwright : réussi sur ce HEAD.
- Les checks Netlify de règles sont terminés avec statut neutre ; ne pas les confondre avec un Deploy Preview confirmé.
- Aucune validation médicale humaine n'est revendiquée ; PR en brouillon, non fusionnée.
- #729 et #708 fermées comme remplacées par cette PR.

### PR #738 — correction de l'hydratation du cas clinique et E2E mobile

- URL : https://github.com/TOKYO203/grok-medical-app/pull/738
- HEAD validé : `384e323ca00229bfac490e56e49e80575761d705`
- Corrige le mismatch SSR/client sur `/cas/$caseId` : le cas n'est résolu qu'après montage client et stabilisation du catalogue ; l'état de chargement précède « Cas introuvable ».
- Reprend à l'identique les 15 scénarios E2E de l'ancienne PR #733 : cinq routes d'apprentissage sur 320, 360 et 390 px, avec contrôle du titre, erreurs JS/hydratation, débordement horizontal et cibles ≥44 CSS px.
- CI, Security et E2E Playwright : réussis. PR en brouillon, non fusionnée.

### PR #730 — restauration des garde-fous E2E et synchronisation

- URL : https://github.com/TOKYO203/grok-medical-app/pull/730
- HEAD validé : `b5e2c99670b6af03058afab3c9e7228bff007394`.
- Restaure les tests Playwright #706, le mécanisme de reprise de synchronisation après conflit #707/#711 et leurs tests.
- Restaure le test de cohérence de date du registre médical et la date 2026-11-08, sans changer la version médicale `v2026.10-Mada`.
- Restaure le protocole de validation clinique et le dossier de revue du 25 décembre, alignés sur le manifeste : 346 fiches, 0 erreur, 0 avertissement, P0=7/P1=85/P2=145/P3=109 ; aucune fiche n'est déclarée médicalement validée.
- En plus de la restauration, garde après chaque réponse asynchrone pour ignorer un résultat de synchronisation obsolète si le bridge est démonté lors d'un changement de compte ; test `scripts/optimus-sync-lifecycle.test.mjs`.
- CI, Security et E2E Playwright : réussis sur `b5e2c99`, y compris le test TypeScript lancé par le wrapper scripts. PR en brouillon, non fusionnée.

### PR #734 — budget global IA fail-closed (remplace #698)

- URL : https://github.com/TOKYO203/grok-medical-app/pull/734
- HEAD validé : `d5fe8de880f9dedfc4fdbd40c72b990ec77a6b4e`
- Cause racine #698 : `rateLimitRequest` échouait fermé, mais `consumeGlobalBudget` conservait le fallback mémoire en production ; le proxy IA utilisait ce second chemin et restait donc fail-open.
- En production, les deux limites (IP et budget global) refusent le trafic si Upstash est absent, indisponible ou renvoie un pipeline incomplet/invalide. Le fallback mémoire reste réservé au développement/test.
- Le plafond quotidien accepte un entier strictement positif ; une configuration invalide retourne 503 et ne désactive plus silencieusement le budget.
- Le quota IP distingue 503 (stockage indisponible) de 429 (quota réellement atteint).
- Tests runtime : store absent, erreur réseau, pipeline partiel, résultats d'expiration absents/invalides, TTL absent, store sain, fallback dev et configuration invalide.
- CI, Security et E2E Playwright : réussis sur `d5fe8de`, y compris les tests TypeScript lancés par le wrapper scripts. PR en brouillon, non fusionnée. La PR #698 a été fermée après remplacement ; aucun merge.

### PR #735 — workflows de sécurité et reprise de base de données

- URL : https://github.com/TOKYO203/grok-medical-app/pull/735
- HEAD validé : `d39303578f4472e4b5d5df4fdaf6737c3aee91c9`
- Le scan Gitleaks conserve le scan du delta base→HEAD pour les PR ; les événements planifiés/manuels évitent de rescanner l'historique ancien déjà révoqué, mais continuent le scan de l'arbre de travail.
- Le workflow de restauration PostgreSQL crée idempotemment le rôle `postgres NOLOGIN` attendu par les migrations avant l'application de celles-ci, puis exécute le cycle backup → destruction/recréation → restore → vérification.
- Test de contrat des deux workflows ajouté.
- CI, Security et E2E Playwright : réussis sur ce HEAD. PR en brouillon, non fusionnée.

### PR #736 — compatibilité CSP avec les vignettes Wikimedia

- URL : https://github.com/TOKYO203/grok-medical-app/pull/736
- HEAD validé : `f7e1e3e561995c13f2fd8b940d6482af0ebd1ff2`
- Ajoute uniquement `https://thumb.wikimedia.org` à `img-src` et à la liste des hôtes d'images autorisés.
- La migration Wikimedia sépare les vignettes (nouvel hôte `thumb.wikimedia.org`) des fichiers originaux (qui restent sur `upload.wikimedia.org`) ; sources officielles : T427465 et documentation Thumbor.
- CI, Security et E2E Playwright : réussis sur ce HEAD. PR en brouillon, non fusionnée.

### PR #737 — atlas duotone des spécialités

- URL : https://github.com/TOKYO203/grok-medical-app/pull/737
- HEAD validé : `21a234f30e8666f89e4c1880121c94eed799d75f`
- Ajoute 22 planches SVG originales pour couvrir les 30 spécialités du programme Madagascar.
- Intègre les planches uniquement dans les cartes de la vue Fiches ; conserve la vue Signes, la recherche et les glyphes compacts du bandeau.
- Neurologie (encéphale/cordon médullaire/repères vertébraux) et Psychiatrie (profil/ondes cérébrales) ont des métaphores distinctes ; Urologie (vessie/uretères/prostate) est maintenant distincte de Néphrologie (rein/néphron).
- CI, Security et E2E Playwright : réussis. Test TypeScript de mapping et test statique du contrat SVG inclus via le glob scripts. PR en brouillon, non fusionnée.

### PR #738 — hydratation du détail de cas et E2E mobile

- URL : https://github.com/TOKYO203/grok-medical-app/pull/738
- HEAD validé : `384e323ca00229bfac490e56e49e80575761d705`
- Corrige la divergence SSR/client sur `/cas/$caseId` : le catalogue est vide au SSR mais peut être chargé avant le premier rendu navigateur ; la résolution du cas attend désormais le montage et la disponibilité du catalogue.
- Affiche un état « Chargement du cas… » jusqu'à la fin du chargement ; « Cas introuvable » n'apparaît qu'après stabilisation du catalogue.
- Reprend 15 scénarios mobiles (5 routes × 3 largeurs : 320/360/390 px) et vérifie les titres attendus, le débordement, les cibles tactiles et les erreurs d'hydratation.
- CI, Security et E2E Playwright : réussis ; 45 tests E2E au total sur le run, dont les 15 scénarios mobiles. PR en brouillon, non fusionnée.

### PR #743 — hydratation Bibliothèque et récupération mobile (remplace #740)

- URL : https://github.com/TOKYO203/grok-medical-app/pull/743
- HEAD validé : `12fcfc347a85d28b994d6c9771771db0bbc66a4c` ; CI, typecheck, lint, build Cloudflare, Security et E2E Playwright réussis.
- Regroupe les corrections de #740 : état de catalogue stable SSR/client jusqu'au montage, badge prix déterministe au premier rendu puis devise détectée après hydratation.
- Ajoute deux E2E mobiles de récupération : Bibliothèque après échec 503 des catalogues publics ; Signes après échec 500 du catalogue protégé, avec reprise sur un identifiant réel du sommaire.
- L'échec initial du nouveau test Bibliothèque a révélé un vrai mismatch SSR/client en cas de panne avant hydratation ; la garde de montage de #740 est incluse et le test passe.
- #740 fermée comme remplacée, sans fusion séparée. PR #743 en brouillon, non fusionnée.

### PR #744 — retrait des photographies de spécialités inutilisées

- URL : https://github.com/TOKYO203/grok-medical-app/pull/744
- HEAD validé : `8497771e4c355f9e911a2f66a550ecb02766b7e5` ; CI, typecheck, lint, build Cloudflare, Security et E2E Playwright réussis.
- La recherche de références a établi que `specialtyPhotoFor` n'avait aucun appel applicatif ; les seules références étaient le module, son test et la commande de tests.
- Retire les 20 photos raster, le module et le test inutilisés ; supprime le test de la commande `npm test`, conserve une note d'audit et ajoute un test empêchant leur réintroduction.
- La branche #744 retire les photos Flickr/Rawpixel non vérifiables ; elles restent sur `main` jusqu'à l'intégration de la PR. Aucune licence n'est revendiquée. Les planches SVG duotone sont suivies séparément dans #737.
- PR #744 en brouillon, non fusionnée.

### PR remplacées / fermées sans fusion

| PR | Remplacée par | État |
|---|---|---|
| #713 | #722, puis #725, puis #739 | Fermée, non fusionnée. |
| #722 | #725, puis #739 | Fermée, non fusionnée ; branche devenue conflictuelle après #699. |
| #717 | #723, puis #742 | Fermée, non fusionnée ; handler QCM repris dans la consolidation Premium. |
| #705 | #724 | Fermée, non fusionnée. |
| #719 | #726, puis #742 | Fermée, non fusionnée ; garde GET repris dans la consolidation Premium. |
| #703 | #728 | Fermée, non fusionnée ; le test CI a confirmé le doublon réel avant correction. |
| #704 | #729 puis #732 | Fermée, non fusionnée ; intégrée à la PR consolidée #732. |
| #708 | #732 | Fermée, non fusionnée ; audit source remplacé par la version actualisée. |
| #729 | #732 | Fermée, non fusionnée ; contenu repris et corrigé dans la PR consolidée. |
| #731 | #730 | Fermée, non fusionnée ; doublon du cœur de reprise de synchronisation. |
| #733 | #738 | Fermée, non fusionnée ; tests mobiles conservés dans la PR de correction d'hydratation. |
| #665 | #666, puis #737 | Fermée, non fusionnée ; ancienne banque visuelle remplacée par l'atlas duotone. |
| #666 | #737 et #743 | Fermée, non fusionnée ; banque 15 variantes et photos raster obsolètes ; améliorations non-atlas différées. |
| #725 | #739 | Fermée, non fusionnée ; tableau de bord reconstruit depuis le `main` courant pour préserver le handoff de #697. |
| #702 | #741 | Fermée, non fusionnée ; audit qualité reconstruit depuis le `main` courant. |
| #740 | #743 | Fermée, non fusionnée ; hydratation Bibliothèque intégrée à la PR combinée avec récupération mobile. |
| #723 | #742 | Fermée, non fusionnée ; tests QCM Premium repris dans la PR consolidée. |
| #726 | #742 | Fermée, non fusionnée ; tests du contenu protégé repris dans la PR consolidée. |
| #667 | #737 | Fermée, non fusionnée ; route ancienne remplacée par une intégration compatible avec les vues Fiches/Signes actuelles. |
| #672 | — | Fermée, non fusionnée ; diff régressif supprimant les drapeaux rouges et des sources de trois fiches. |
| #688 | #736 | Fermée, non fusionnée ; correctif CSP reconstruit depuis main. |
| #698 | #734 | Fermée, non fusionnée ; chemin de budget global encore fail-open dans la proposition initiale. |
| #701 | #735 | Fermée, non fusionnée ; workflows reconstruits depuis main avec tests. |

## 4. Travaux restant à faire — priorités

| Priorité | Sujet | État | Prochaine action |
|---|---|---|---|
| P0 | PR #739 | HEAD précédent `c9e2963` : CI/Security/E2E/build verts ; nouvelle mise à jour documentaire en cours de validation | Confirmer les checks du HEAD exact après ce commit ; ne pas fusionner automatiquement. |
| P0 | PR #723 — QCM Premium | CI/Security/E2E verts sur `33322da` | Conserver la limite de 4 KiB en octets UTF-8 et les tests de flux ; revue humaine à la fin du lot. |
| P0 | PR #726 — garde d'accès Premium | CI/Security/E2E verts sur `0d28e39` | Conserver les tests HTTP de l'accès protégé ; revue humaine différée à la fin. |
| P1 | Finalisation technique/éditoriale | PR #721, #723–#740 techniquement stabilisées, hors contrôles finaux du suivi documentaire #739 | Confirmer le HEAD final #739, vérifier le triage #636 et figer les SHA ; revue humaine en toute dernière étape. |
| P1 | Revue clinique du corpus | Dernière étape, non commencée | Après clôture des travaux internes, utiliser le pack #710 pour une revue humaine traçable des 346 fiches en attente. |
| P1 | PR #732 — pilote « Douleur thoracique » | CI/Security/E2E verts sur `7b250f0` ; contenu prééditorialisé, non validé médicalement | Garder l'audit source–affirmation synchronisé ; revue clinique finale sur le hash exact. |
| P1 | Audit qualité/UX #702 | Addendum de suivi validé sur `a965dca` ; 346 fiches toujours en attente médicale | Terminer le triage #636 ; conserver la distinction entre contrôles structurels et validation clinique. |
| P1 | PR #724 — contrôle des sources | CI/Security/E2E verts sur `ca649c2` | Conserver le contrôle du corpus réel ; revue de code en dernière étape. |
| P1 | PR #728 — objectif pédagogique en double | CI/Security/E2E verts sur `e3e5bf9` | Conserver le test d'unicité du rendu ; revue de code en dernière étape. |
| P1 | PR #730 — restauration et cycle de vie de la synchronisation | CI/Security/E2E verts sur `b5e2c99` | Conserver le test anti-réponse obsolète et les gardes après `await`. |
| P2 | Déduplication éditoriale #703/#704 | Remplacées par #728/#732 | Le double rendu est corrigé ; la fiche thoracique est consolidée dans #732. |
| P0 | PR #734 — budget global IA | CI/Security/E2E verts sur `d5fe8de` | Conserver l'échec fermé en production ; vérifier les variables Upstash et le sel avant toute ouverture publique. |
| P1 | PR #735 — workflows sécurité et reprise DB | CI/Security/E2E verts sur `d393035` | Préserver le scan Gitleaks du delta et du working tree ; vérifier périodiquement le smoke test de restauration. |
| P1 | PR #736 — hôte Wikimedia dans CSP | CI/Security/E2E verts sur `f7e1e3e` | Garder l'allowlist limitée au seul hôte de vignettes vérifié ; les originaux restent sur upload.wikimedia.org. |
| P1 | PR #738 — hydratation cas clinique + E2E mobile | CI/Security/E2E verts sur `384e323` | Conserver le rendu serveur/client initial identique et les 15 scénarios 320/360/390 px. | 
| P1 | PR #740 — hydratation Bibliothèque | CI/Security/E2E verts sur `aaa9a90` | Garder le squelette SSR jusqu'au montage et le badge prix stable au premier rendu. |
| P2 | UX mobile et tests transversaux | À renforcer | Après les détails d'apprentissage, étendre aux états vides, erreurs réseau et chargements différés. |
| P1 | PR #737 — atlas duotone des spécialités | CI/Security/E2E verts sur `21a234f` | Conserver les 22 variantes, la distinction Neuro/Psychiatrie et Urologie/Néphrologie ; revue visuelle humaine différée à la fin. |
| P2 | PR #721 — dépendances npm | CI/Security/E2E verts sur `c60cc5d`, mergeable=true | Revoir les changements de versions et vérifier les éventuels changements de comportement avant fusion. |
| P2 | Généralisation aux spécialités | En cours via #737 | Étendre les standards aux autres surfaces après revue visuelle finale. |

## 5. Règles de travail et de validation

1. Lire `AGENTS.md`, ce tableau de bord, `docs/AGENT-ONBOARDING.md` et `docs/AGENT-HANDOFF.md` avant de reprendre un chantier.
2. Vérifier l'état réel des PR, branches, SHA et workflows sur GitHub ; les statuts historiques ne décrivent pas forcément le HEAD courant.
3. Reproduire le problème et identifier le code réellement exécuté avant de modifier.
4. Ajouter un test de non-régression pertinent ; privilégier les tests HTTP réels pour les frontières de sécurité.
5. Exécuter les contrôles ciblés puis les workflows requis sur le SHA final.
6. Distinguer tests automatisés, revue humaine du code et validation médicale.
7. Ne jamais pousser directement sur `main`, force-push une branche partagée ou contourner les protections.
8. Ne jamais déclarer une fusion, un déploiement ou une validation sans preuve observable.
9. Vercel et le paiement restent hors périmètre pour le moment.

## 6. Format obligatoire de mise à jour

À chaque lot significatif, noter :

- Date et identifiant du lot.
- Problème constaté et cause racine.
- Fichiers modifiés.
- PR et SHA exact.
- Tests exécutés : nom, résultat, SHA, lien/run si disponible.
- Limites connues et risques résiduels.
- Revue humaine requise et statut.
- Prochaine action précise.

> Un statut « réussi » doit toujours être associé au commit exact testé. Si le code change, les résultats précédents deviennent des preuves historiques et les contrôles pertinents doivent être rejoués.
