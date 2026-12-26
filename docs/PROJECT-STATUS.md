# Optimus — état du projet

> Document de pilotage vivant. Mettre à jour ce fichier à chaque lot significatif : travaux livrés, preuves de tests, risques, décisions et prochaines étapes.
>
> **Dernière mise à jour : 2026-12-26**  
> **Dépôt :** `TOKYO203/grok-medical-app`  
> **Production cible :** Cloudflare Worker — `https://optimus.carabin.workers.dev`  
> **Règle de livraison :** aucune fusion ni aucun déploiement automatique par cet état des lieux. Les contrôles automatisés ne remplacent pas la revue humaine.

## 1. Synthèse exécutive

| Domaine | État | Commentaire |
|---|---|---|
| Fondations techniques et sécurité | En progression | Plusieurs lots ont été livrés ; poursuivre les tests sur les routes réelles et les contrôles d'accès. |
| Qualité éditoriale et pédagogique | En progression | Le pilote « Douleur thoracique » et les standards éditoriaux restent prioritaires. |
| Validation médicale humaine | À organiser | L'audit #702 a identifié 346 fiches en attente de revue médicale (236 pathologies, 110 signes). |
| UX et parcours produit | En progression | Plusieurs corrections ciblées sont intégrées ; compléter les tests transversaux et mobiles. |
| Illustrations et licences | En progression | Des contrôles de licence existent ; poursuivre la vérification de couverture et des attributions. |
| Documentation et traçabilité | En progression | `docs/DECISIONS.md` consigne les décisions ; ce fichier centralise désormais l'avancement. |

## 2. Travaux réalisés et repères vérifiables

### PR fusionnées récemment

| PR | Sujet | État / portée |
|---|---|---|
| #699 | Traçabilité inter-agents et standard pré-revue | Fusionnée dans `main` (commit de base actuel `7cf17d9`). Ajoute le relais inter-agents et les standards de qualité éditoriale. |
| #710 | Pack de revue clinique | Fusionnée. Prépare l'organisation de la revue humaine ; ne vaut pas validation médicale des fiches. |
| #715 | Normalisation des spécialités des decks neurologie/urgences | Fusionnée. |
| #716 | Réconciliation du registre des crédits d'images de nosographie | Fusionnée. |
| #718 | Sélection du cas suivant selon la spécialité canonique | Fusionnée. Aligne le parcours de détail sur le résolveur de spécialité utilisé par la liste. |
| #720 | Couverture chirurgie viscérale et crédits d'illustrations | Fusionnée. |

### Correctifs et décisions consignés dans le dépôt

- **BUG-1 (2026-12-16)** : sécurisation du rendu des démarches lorsque les étapes premium ne sont pas encore chargées ; état de récupération en cas d'échec. Voir `docs/DECISIONS.md`.
- **BUG-2 (2026-12-16)** : normalisation du type `verificationNotes` dans 122 fiches de nosographie ; le journal rapporte la vérification du rendu des 366 pages correspondantes.
- **CAT-1 (2026-12-26)** : harmonisation des spécialités de 16 decks (neurologie et urgences), avec test de non-régression.
- **UX-IMG-2 (2026-12-26)** : correction de la traçabilité des licences et des attributions du livre Signes.
- **UX-CASE-1 (2026-12-26)** : sélection du cas suivant à partir de la spécialité canonique.
- **SEC-CONTENT-1 (2026-12-26)** : description du manifeste de nosographie alignée sur le stockage privé et la route de livraison protégée.
- **DOC-STATUS-1 (2026-12-26)** : création de ce tableau de bord ; `AGENTS.md` et `docs/AGENT-ONBOARDING.md` imposent désormais sa lecture. Le protocole d'onboarding a aussi été corrigé pour interdire le push direct sur `main` et exiger une PR.

Les détails et motifs sont conservés dans `docs/DECISIONS.md`. Les mentions de tests dans ce journal décrivent les preuves consignées par les lots concernés ; elles ne signifient pas que tous ces contrôles ont été rejoués sur le HEAD actuel de `main`.

## 3. PR en cours et preuves de validation

### PR #722 — manifeste de nosographie et livraison protégée

- URL : https://github.com/TOKYO203/grok-medical-app/pull/722
- Branche : `fix/pathology-manifest-security-description-sync-main-20261226`
- Dernier SHA du tableau de bord avant ce lot documentaire : `c78915610267d596c5bc80cff68d02961b78a110`. Des commits documentaires complémentaires ont ensuite actualisé `AGENTS.md` et `docs/AGENT-ONBOARDING.md` ; vérifier le HEAD exact sur la PR avant d'interpréter les checks.
- Base de création : `main` à `724adf16b6c9faa8fb8e951991e2caef1171f584`. Le `main` courant est `7cf17d996ed3dafa7f02700e19c95c6d62e903ed` après fusion de #699 ; la branche est donc en retard d'un commit, sans conflit signalé.
- État observé : PR ouverte, non fusionnée, `mergeable=true`.
- Périmètre du correctif : métadonnées du manifeste, test de non-régression, journal de décision et présent tableau de bord. Aucun changement de route runtime, de contrôle d'accès, de contenu médical ou de paiement.

**Contrôles réussis sur le HEAD `a20c2e1` (2026-12-26) :**

| Contrôle | Résultat observé |
|---|---|
| CI — run 51931045729 | Réussi |
| E2E — run 51931045808 | Réussi |
| Security — run 51931045761 | Réussi |
| Netlify Deploy Preview | Réussi : https://deploy-preview-722--cheerful-otter-56f2b3.netlify.app |

Les trois workflows ont réussi sur le HEAD `361d7f0` : CI `51931418413`, Security `51931418411` et E2E `51931418535`. Sur `c789156`, CI `51934226279` et Security `51934226206` ont réussi ; E2E `51934226177` est encore en cours. Des modifications documentaires supplémentaires ont été ajoutées ensuite ; leurs contrôles doivent être relancés sur le HEAD final. Le déploiement Netlify Preview précédent était publié sur `361d7f0` : https://deploy-preview-722--cheerful-otter-56f2b3.netlify.app.

**Décision de livraison :** ne pas considérer la PR comme fusionnée ou médicalement approuvée. Attendre les checks du HEAD `c789156`, puis obtenir la revue/autorisation humaine requise.

### PR #723 — sécurisation QCM Premium (remplace #717)

- URL : https://github.com/TOKYO203/grok-medical-app/pull/723
- Branche : `fix/premium-quiz-http-handler-tests-20261226`
- HEAD courant au moment de cette mise à jour : `446e1afa86c9b363d7f0c6d9d0cdbd6353dc22fd`
- #717 a été fermée comme doublon/supersédée ; aucune fusion de #717.
- Le handler HTTP est isolé dans `src/server/quiz-answer-handler.ts` et reçoit les dépendances de production par la route TanStack.
- Tests de requêtes/réponses : succès/correction erronée, decks/diagnostics, jeton absent/invalide, secret absent, quota, corps malformé/surdimensionné, choix invalide, item/question absents, cache `no-store`.
- Tests complémentaires : projection de QCM sans `correct` ni `explanation`, sans mutation de la source serveur.

**Validation réussie sur le HEAD `446e1af` :**
- Suite de tests, typecheck, lint et build Cloudflare : réussis.
- Security : CodeQL, audit dépendances et secret scan réussis.
- E2E Playwright : réussi (run `51933589347`).
- Première exécution sur `92d9f3d` : 315 tests réussis, mais typecheck échoué sur une inférence du corps JSON (`never`). Correction dans `446e1af` par un type explicite `QuizAnswerBody`.
- PR #717 fermée comme supersédée ; aucun commit de #717 fusionné.
- Revue humaine de code : aucune revue enregistrée ; PR ouverte et non fusionnée.

### PR #724 — validation des sources sur les fiches canoniques (remplace #705)

- URL : https://github.com/TOKYO203/grok-medical-app/pull/724
- Branche : `fix/content-quality-canonical-source-check-20261226`
- HEAD : `ca649c2ea2092f27a6f41766be7ab50d4518bf44`
- Corrige le validateur : les fiches canoniques sont reconnues par `kind === "pathology" || kind === "sign"`, et non par l'ancien champ `status`.
- Ajoute des fixtures pour pathologies, signes, fiches sourcées et JSON non-fiches.
- Ajoute un test d'intégration qui exécute le validateur sur le corpus réel `private/content/pathologies` + `private/content/signes`.

**Validation observée :**
- `npm test`, y compris le contrôle du corpus réel : réussi.
- Typecheck, lint, build Cloudflare : réussis.
- Security : CodeQL, audit dépendances et secret scan : réussis.
- E2E Playwright : réussi (run `51933978237`).
- PR #705 fermée comme supersédée ; aucune fusion de #705.
- Revue humaine de code : aucune revue enregistrée ; PR ouverte et non fusionnée.
- La présence d'une source ne prouve pas son autorité, son actualité ni l'étayage de chaque affirmation ; revue médicale humaine toujours nécessaire.

### PR #713 — doublon remplacé

- Fermée comme doublon de #722.
- Non fusionnée.
- La branche de #722 a été recréée depuis `main` afin d'éviter un force-push ou une réécriture de branche partagée.

## 4. Travaux restant à faire — ordre de priorité

| Priorité | Sujet | État | Prochaine action attendue |
|---|---|---|---|
| P0 | Stabiliser #722 | CI/Security verts sur `c789156`, E2E en cours ; suivis documentaires postérieurs | Vérifier les workflows et la Preview sur le HEAD final de la branche, puis obtenir la revue humaine requise. |
| P0 | Sécurisation QCM Premium — #723 (remplace #717) | Checks CI/Security/E2E verts sur `446e1af`, revue humaine absente | Obtenir la revue humaine appropriée avant toute fusion. |
| P0 | Garde d'accès Premium — #719 | À reconstruire | Repartir de `main` ; tester la route réelle : accès direct hors UI, jeton absent/invalide/expiré, secret/config absent, réponses d'erreur et politique de cache. |
| P1 | Revue clinique du corpus | À organiser | Utiliser le pack #710 ; planifier une revue humaine traçable des 346 fiches en attente. |
| P1 | Pilote « Douleur thoracique » | En cours / à consolider | Finaliser la qualité éditoriale, les objectifs, la structure, les sources et les pièges pédagogiques avant revue médicale. |
| P1 | Audit qualité pédagogique/UX — #702 | À exploiter | Transformer les constats d'audit en tâches suivies, vérifier les corrections et mesurer les régressions. |
| P1 | Traçabilité inter-agents — #699 | Fusionnée dans `main` | Maintenir le relais et actualiser ce tableau de bord à chaque lot. |
| P1 | Contrôle des sources — #724 (remplace #705) | Checks CI/Security/E2E verts, revue humaine absente | Obtenir la revue humaine ; le test du corpus réel passe déjà. |
| P2 | Déduplication éditoriale — #703 puis #704 | En attente | Stabiliser #703 puis reprendre #704, qui en dépend ; vérifier qu'aucun objectif ni paragraphe utile n'est perdu. |
| P2 | UX mobile et tests transversaux | À renforcer | Tester les parcours principaux sur petites largeurs, états vides, erreurs réseau et chargements différés. |
| P2 | Généralisation aux spécialités | Partielle | Étendre les standards et les icônes duotone médicales seulement après validation du pilote et contrôle qualité. |

## 5. Règles de travail et de validation

1. Lire `AGENTS.md` et les documents de référence indiqués avant toute intervention importante.
2. Reproduire le problème et identifier le code réellement exécuté avant de modifier.
3. Ajouter un test de non-régression pertinent ; privilégier les tests d'intégration HTTP lorsque la sécurité d'une route est en jeu.
4. Exécuter les contrôles ciblés puis les workflows requis sur le nouveau SHA.
5. Contrôler le diff, le périmètre, les dépendances, le statut de la PR et les commentaires/reviews.
6. Ne jamais confondre tests automatisés, revue humaine du code et validation médicale.
7. Ne jamais pousser directement sur `main`, contourner les protections ou force-push une branche partagée.
8. Ne jamais déclarer une fusion, un déploiement ou une validation sans preuve observable.
9. Ne pas rouvrir les sujets explicitement écartés : Vercel n'est pas la cible de déploiement ; le paiement est hors périmètre pour le moment.

## 6. Format obligatoire de mise à jour

À chaque lot terminé, ajouter ou actualiser :

- **Date et identifiant du lot**
- **Problème constaté et cause racine**
- **Fichiers modifiés**
- **PR et SHA exact**
- **Tests exécutés** : nom, résultat, SHA, lien/run si disponible
- **Limites connues et risques résiduels**
- **Revue humaine requise** : oui/non, et statut
- **Prochaine action**

> **Important :** un statut « réussi » doit toujours être associé au commit exact testé. Si le code change, les résultats précédents deviennent des preuves historiques et les contrôles pertinents doivent être rejoués.
