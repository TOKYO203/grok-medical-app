# Agent handoff — Optimus

> **Source de vérité opérationnelle pour la reprise inter-agents.**
> Dernière mise à jour : 2026-12-26.
> Ce document est append-only pour le journal : ne pas effacer les constats antérieurs. Mettre à jour la section « État courant » à chaque reprise.

## 1. Mission et méthode

Ce dépôt est le projet **Optimus / Grok Medical App**. Tout agent qui reprend un chantier doit pouvoir identifier les changements réellement effectués, les preuves, les risques, les décisions et la prochaine action sans dépendre d'une conversation antérieure.

Règles de travail :
1. Lire `AGENTS.md`, puis `docs/AGENT-ONBOARDING.md`, puis ce document avant toute intervention.
2. Vérifier l'état réel du dépôt, des PR, des commits et des checks avant d'agir. Ce journal est un relais, pas une preuve plus forte que GitHub.
3. Ne jamais déclarer un changement fusionné, déployé ou validé sans preuve vérifiable (SHA, statut PR, workflow).
4. Toute modification de code doit être isolée dans une branche et une PR, avec tests ciblés et description des risques.
5. Après chaque action significative, consigner date, périmètre, fichiers, SHA/PR, checks, résultat et prochaine étape.
6. En cas de doute ou de conflit entre consignes, arrêter l'action risquée et demander clarification.

## 2. Garde-fous explicites du chantier actuel

- **Paiement hors périmètre** : ne pas modifier les routes checkout, webhooks, RPC, commandes d'achat, délivrance de licences liée au paiement, ni les flux financiers. L'utilisateur a demandé de laisser le paiement de côté.
- Ne pas contourner les protections de branche GitHub, même si une fusion semble techniquement possible.
- Ne pas présenter les statuts neutres/inapplicables comme des échecs bloquants.
- Ne pas affirmer qu'une mise en production a eu lieu sans vérifier le workflow de déploiement correspondant.
- L'audit de sécurité peut continuer sur les surfaces non liées au paiement, notamment activation de licence et API IA, en restant dans le périmètre exact des PR documentées.
- Les changements de synchronisation doivent rester limités aux données d'apprentissage/progression ; ne pas étendre l'audit aux tables ou flux commerciaux.

## 3. État courant — vérifié le 2026-12-26

> **Tête `main` vérifiée :** `14525860895a6a5e5ea54e889c55e93da873ef6d`.  
> **Source de vérité détaillée :** `docs/PROJECT-STATUS.md` et les HEAD/checks GitHub. Les historiques ci-dessous ne remplacent jamais l'état live. Les PR #742, #746, #748 et #749 sont fusionnées après contrôles automatisés verts. Aucun déploiement production ni aucune revue humaine ne sont revendiqués.

| PR | Sujet | HEAD / état | Checks vérifiés | Prochaine action |
|---|---|---|---|---|
| [#721](https://github.com/TOKYO203/grok-medical-app/pull/721) | 46 mises à jour npm mineures/patch | `c60cc5d`, ouverte, mergeable | CI/Security/E2E verts | Revue technique finale de compatibilité des dépendances. |

| [#724](https://github.com/TOKYO203/grok-medical-app/pull/724) | Validation des sources sur fiches canoniques | `ca649c2`, ouverte | CI/Security/E2E verts | Garder le contrôle du corpus réel ; ne pas assimiler présence de source et justesse clinique. |
| [#742](https://github.com/TOKYO203/grok-medical-app/pull/742) | Tests HTTP QCM + contenu Premium | `ff9cf81`, fusionnée | CI/Security/E2E verts sur PR et commit de fusion | Préserver l'ordre authentification → lecture, le plafond 4 KiB et la non-divulgation des réponses. |
| [#746](https://github.com/TOKYO203/grok-medical-app/pull/746) | Audit qualité produit | `d395db1`, fusionnée | CI/Security/E2E verts sur PR | Garder les 346 fiches en attente de revue humaine signée. |
| [#748](https://github.com/TOKYO203/grok-medical-app/pull/748) | Tests E2E de récupération mobile | `d38d1f2`, fusionnée | CI/Security/E2E verts sur PR | Garder les tests Bibliothèque/Signes et la préparation sans course d'hydratation. |
| [#749](https://github.com/TOKYO203/grok-medical-app/pull/749) | Manifeste et tableau de bord projet | `1452586`, fusionnée (HEAD PR `53fef4c`) | CI/Security/E2E/build et post-merge verts | Maintenir le manifeste, le tableau de bord et le handoff synchronisés avec les PR réellement fusionnées. |

| [#728](https://github.com/TOKYO203/grok-medical-app/pull/728) | Double rendu de l'objectif pédagogique | `e3e5bf9`, ouverte | CI/Security/E2E verts | Garder le test d'unicité du rendu. |
| [#730](https://github.com/TOKYO203/grok-medical-app/pull/730) | Restauration E2E/synchronisation et garde anti-réponse obsolète | `b5e2c99`, draft | CI/Security/E2E verts | Ne jamais retirer les gardes après `await` lors d'un changement de compte. |
| [#732](https://github.com/TOKYO203/grok-medical-app/pull/732) | Pilote « Douleur thoracique » et audit source–affirmation | `2cd3554`, draft | CI/Security/E2E verts | Source PE multisociétés 2026 ajoutée ; référentiel principal et faisabilité locale à arbitrer en revue médicale. |
| [#738](https://github.com/TOKYO203/grok-medical-app/pull/738) | Hydratation cas clinique + E2E mobile | `384e323`, draft | CI/Security/E2E verts ; 15 scénarios mobiles (45 tests E2E globaux) | Garder le rendu SSR/client identique et les 15 scénarios à 320/360/390 px. |
| [#743](https://github.com/TOKYO203/grok-medical-app/pull/743) | Hydratation Bibliothèque + récupération mobile Bibliothèque/Signes | `12fcfc3`, draft | CI/Security/E2E verts | Garder le rendu SSR/client initial identique, le badge prix stable et les tests de retry 360 px. #740 remplacée. |
| [#744](https://github.com/TOKYO203/grok-medical-app/pull/744) | Retrait des photos raster inutilisées | `8497771`, draft | CI/Security/E2E verts | Garder le test interdisant le retour des photos raster et du mapping non utilisé. |

| [#734](https://github.com/TOKYO203/grok-medical-app/pull/734) | Budget global IA fail-closed | `d5fe8de`, draft | CI/Security/E2E verts | Upstash partagé obligatoire en production ; fallback mémoire uniquement en dev/test. |
| [#735](https://github.com/TOKYO203/grok-medical-app/pull/735) | Scan secrets et reprise DB | `d393035`, draft | CI/Security/E2E verts | Garder le scan du working tree et le rôle postgres avant migrations. |
| [#736](https://github.com/TOKYO203/grok-medical-app/pull/736) | CSP vignettes Wikimedia | `f7e1e3e`, draft | CI/Security/E2E verts | Allowlist exacte `thumb.wikimedia.org`, aucun wildcard. |
| [#737](https://github.com/TOKYO203/grok-medical-app/pull/737) | Planches SVG duotone des spécialités | `21a234f`, draft | CI/Security/E2E verts | Garder les 22 variantes, les 30 libellés mappés et les distinctions Neuro/Psychiatrie + Urologie/Néphrologie. |
| [#702](https://github.com/TOKYO203/grok-medical-app/pull/702) | Audit qualité produit | Ouverte | Addendum de suivi ; CI/Security/E2E verts | Terminer le triage #636 et conserver le statut des 346 fiches en attente. |

**PR anciennes fermées sans fusion :** #665/#666 → #737 et #744 (photos raster retirées dans la PR, non encore fusionnée ; améliorations non-atlas différées) ; #667 → #737 ; #688 → #736 ; #698 → #734 ; #701 → #735 ; #702 → #741 → #746 ; #703 → #728 ; #704/#708/#729 → #732 ; #705 → #724 ; #713/#722/#725 → #739 → #749 ; #717/#723 → #742 (fusionnée) ; #719/#726 → #742 (fusionnée) ; #731 → #730 ; #733 → #738 ; #740 → #743 ; #745 → #748. #739, #741 et #745 sont fermées sans fusion ; leurs contenus ont été repris respectivement par #749, #746 et #748. #672 a été fermée après constat de régression (suppression de red flags et de sources sur trois fiches). #697 et #699 sont fusionnées ; #706/#707/#710/#711/#718/#720 sont également fusionnées.

**État du corpus clinique :** 346 fiches `pending-medical-review` (236 pathologies, 110 signes), manifeste structurel 0 erreur/0 avertissement, priorités P0=7, P1=85, P2=145, P3=109. Ces chiffres ne sont pas une validation médicale. Le pilote #732 n'est pas signé par un médecin.

**Ordre de travail :** finir les contrôles internes des PR, vérifier les derniers SHA, traiter le triage technique restant, puis préparer la revue humaine en toute dernière étape. Ne pas demander ni simuler une revue clinique avant la clôture de nos travaux internes. Aucun merge ni déploiement automatique.

## Historique des PR et constats antérieurs — ne pas utiliser comme état courant

> Les entrées ci-dessous sont conservées pour la traçabilité. Elles peuvent contenir des états ou des hypothèses dépassés ; la section 3 et `docs/PROJECT-STATUS.md` priment.

### PR #696 — fusionnée
- Titre : `fix(ai): correct cache keys and provider budget accounting`
- Branche : `fix/ai-cache-budget-accounting`
- Commit de tête : `94da13cffc0933ee9f804e0683fb1ad22c067679`
- URL : https://github.com/TOKYO203/grok-medical-app/pull/696
- Statut vérifié : **fermée et fusionnée**.
- Portée : clé de cache IA tenant compte de la température normalisée ; consommation du budget global déplacée après rate-limit, validation et cache hit, avant génération fournisseur ; tests de régression adaptés.
- Checks rapportés au moment de la fusion : suite bloquante, E2E, CodeQL, audit dépendances, secret scan et build Cloudflare réussis.
- Ne pas en déduire que la production a été déployée : vérifier le workflow de déploiement du commit de merge séparément.

### PR #697 — état à revalider
- Titre : `fix(security): align H3 license activation guards`
- Branche : `fix/license-activation-parity`
- Dernier SHA connu : `ccb10d19742e74a5e8becfb60fc8739e3ddd712a`
- URL : https://github.com/TOKYO203/grok-medical-app/pull/697
- Portée : rate-limit avant lecture du corps, limite de taille 4 KiB, parsing JSON contrôlé, réponses fail-safe 503, no-store ; documentation de sécurité et tests de régression ajustés.
- **Re-vérifier le statut et les checks avant toute action.**

### PR #698 — état à revalider
- Titre : `fix(ai): fail closed when global budget storage is unavailable`
- Branche : `fix/ai-budget-fail-closed`
- SHA connu : `38cc6c2209462ba47abe1bde94fc035ff5edc2ad`
- URL : https://github.com/TOKYO203/grok-medical-app/pull/698
- Portée : le budget global IA échoue en mode fermé en production si le stockage Upstash est indisponible/non configuré ; distinction entre panne de stockage et quota épuisé ; tests associés.
- **Re-vérifier le statut et les checks avant toute action.**

### PR #699 — journal inter-agents et standard qualité
- URL : https://github.com/TOKYO203/grok-medical-app/pull/699
- Branche : `docs/agent-handoff-traceability`
- État vérifié le 2026-12-25 : ouverte, non fusionnée, non draft, mergeable ; tête `533f794aeea1e13bee16bcc8ac05d8c467898f0f`.
- Checks du commit de tête : CI, Security et E2E terminés avec `success`.
- La PR porte le journal de reprise, le standard qualité, l'audit pilote et le protocole de collaboration inter-agents. Elle n'est pas encore dans `main`.

### PR #702 — audit qualité produit
- URL : https://github.com/TOKYO203/grok-medical-app/pull/702
- Branche : `audit/product-quality-2026-12-25`
- État vérifié le 2026-12-25 : ouverte, non fusionnée, mergeable.
- Rapport : `docs/PRODUCT-QUALITY-AUDIT-2026-12-25.md`.
- Audit statique uniquement : aucun test local, Playwright ou parcours navigateur n'a été exécuté dans le cadre de cet audit.
- Constat majeur : 346 fiches (236 pathologies + 110 signes) sont encore au statut `pending-medical-review`. Zéro erreur/warning du manifeste ne constitue pas une validation clinique.
- Le contrôle de sources de `scripts/content-quality-check.mjs` semble utiliser `obj.status` comme discriminant alors que le schéma canonique s'appuie sur `kind` et `reviewStatus` ; à confirmer par lecture des schémas et test de régression avant correction.
- La couverture smoke mobile ne couvre pas explicitement les routes de détail pathologie, signe, cas et examen blanc.
- Des instructions historiques de contribution évoquent encore le push direct sur `main` ; elles doivent être alignées sur la protection réelle de branche et le workflow PR.
- Le pack de revue clinique et les dates de validation/version doivent être actualisés sans prétendre à une validation médicale non signée.

## 4. Audit de synchronisation — constat historique corrigé par #730

Fichiers examinés :
- `src/components/optimus-sync-bridge.tsx`
- `src/lib/optimus-sync-model.ts`
- `src/lib/optimus-sync.ts`
- `src/lib/optimus-sync-recovery.ts`
- `src/lib/optimus-sync-recovery.test.ts`

Constats et corrections :
- Le modèle fusionne les progressions locales/distantes et s'appuie sur une révision optimiste côté serveur.
- Le chemin de reprise après conflit est maintenant isolé dans `pushOptimusSnapshotWithRecovery` : une seule tentative de reprise bornée est effectuée ; un second conflit échoue explicitement au lieu de boucler.
- Une revue complémentaire a identifié un risque de réponse réseau obsolète après démontage du bridge lors d'un changement de compte. Les réponses de pull/push sont maintenant ignorées si `disposed` est vrai, avant toute application de snapshot ou écriture du propriétaire local.
- Tests : reprise de conflit, fusion et garde de cycle de vie via `scripts/optimus-sync-recovery.test.mjs` et `scripts/optimus-sync-lifecycle.test.mjs`.
- HEAD #730 `b5e2c99670b6af03058afab3c9e7228bff007394` : CI, Security et E2E Playwright réussis. Aucun statut de validation clinique n'est concerné. immédiate.
- Le chemin normal de push semble déjà effectuer une nouvelle tentative après un conflit.
- Les tests présents couvrent surtout la logique pure de fusion ; aucun test d'intégration du conflit pendant l'initialisation n'a encore été identifié.

**À faire avant de modifier :** rechercher les tests du bridge et vérifier le cycle d'initialisation complet. Écrire un test reproductible du conflit d'initialisation. Si le défaut est confirmé, proposer une réconciliation bornée (nombre de tentatives limité, backoff/erreur explicite, pas de boucle infinie) dans une PR dédiée.

## 5. Prochaines actions — ordre recommandé

1. Terminer et vérifier les workflows du HEAD final de la PR #739, tableau de bord et handoff reconstruits depuis le `main` courant.
2. Recharger les SHA/checks exacts des PR ouvertes #721, #723, #724, #726, #728, #730 et #732–#737 ; ne jamais confondre les checks d'un ancien SHA avec le HEAD courant.
3. Terminer le triage produit restant (#636), notamment les parcours non couverts par les E2E mobile et les éventuels défauts de navigation.
4. Maintenir les garde-fous de qualité : contrôle des sources sur le corpus réel (#724), tests HTTP Premium (#723/#726), synchronisation (#730), sécurité du budget IA (#734), workflows (#735), CSP (#736) et atlas des spécialités (#737).
5. Finaliser le pilote « Douleur thoracique » (#732) sur le plan éditorial et source–affirmation ; conserver explicitement l'absence de validation médicale.
6. Préparer le paquet de revue humaine du pilote et des 346 fiches seulement après la fin de nos contrôles internes. La revue humaine est la dernière étape ; aucun agent IA ne modifie les statuts de validation.
7. Aucune fusion ni aucun déploiement production automatique ; ignorer Vercel et paiement tant qu'ils ne sont pas explicitement réouverts.

### 2026-12-25 — Actualisation de l'état courant et checks PR
- **Agent / session :** ChatGPT, reprise documentaire Optimus.
- **Objectif :** rendre le relais inter-agents immédiatement exploitable sans obliger le prochain agent à reconstituer l'état des PR à partir du journal historique.
- **État initial vérifié :** PR #699 ouverte, non fusionnée, non draft, mergeable, tête `533f794aeea1e13bee16bcc8ac05d8c467898f0f`. PR #705 ouverte, non fusionnée, draft, mergeable, tête `622f8ab96fc4c12718efbfb9531ffc0355f878ec`.
- **Actions et fichiers touchés :** ajout d'une synthèse opérationnelle en tête du §3 avec état, SHA, checks et prochaine action pour #699 et #705 ; précision de la fiche #699.
- **Commits / PR :** mise à jour de `docs/AGENT-HANDOFF.md` sur `docs/agent-handoff-traceability` ; commit à renseigner après écriture ; PR #699.
- **Tests et checks :** aucun test applicatif exécuté pour cette modification documentaire. Checks GitHub CI, Security et E2E du SHA #699 `533f794aeea1e13bee16bcc8ac05d8c467898f0f` : success. Checks du SHA #705 `622f8ab96fc4c12718efbfb9531ffc0355f878ec` : success.
- **Décisions / raisons :** distinguer le statut PR, les checks automatisés et la validation médicale ; ne pas confondre succès CI avec validation du contenu.
- **Risques ou limites :** l'état est un instantané et doit être rechargé à chaque reprise. #705 reste draft malgré ses checks verts.
- **Prochaine action exacte :** faire relire #699 ; examiner le diff et les tests de #705 avant de décider de son passage en revue.

## 6. Format de journal de reprise

Pour chaque nouvelle session, ajouter une entrée en tête de cette section :

### YYYY-MM-DD — [ID court / sujet]
- **Agent / session :**
- **Objectif :**
- **État initial vérifié :**
- **Actions et fichiers touchés :**
- **Commits / PR :**
- **Tests et checks :**
- **Décisions / raisons :**
- **Risques ou limites :**
- **Prochaine action exacte :**

Ne jamais remplacer une observation par une supposition. Marquer explicitement « à vérifier » lorsque la preuve manque.

## 7. Journal des décisions qualité — 2026-12-25

### QLT-001 — La revue humaine médicale intervient après la prévalidation éditoriale et pédagogique
- **Décision :** aucune fiche ne doit être envoyée en revue médicale tant qu'elle n'a pas passé un contrôle structurel, pédagogique, rédactionnel et une prévalidation de cohérence/sources.
- **Motif :** le temps du médecin correcteur doit être consacré à l'exactitude clinique, aux nuances et aux arbitrages médicaux, pas à réécrire des fiches désorganisées ou corriger des défauts éditoriaux évitables.
- **Exigences :** supprimer les redondances, objectifs répétés, rubriques inutiles, contradictions internes, formulations vagues, fautes et incohérences de présentation.
- **Limite :** la prévalidation par IA ou scripts ne vaut jamais validation médicale. Le statut reste `pending-medical-review` jusqu'à une validation humaine documentée.
- **Périmètre pilote :** fiches d'orientation diagnostique.
- **Référence normative :** `docs/PRODUCT-QUALITY-STANDARD.md`.

### QLT-002 — Les défauts éditoriaux évitables sont des anomalies bloquantes
- **Décision :** les répétitions injustifiées (notamment objectifs pédagogiques répétés), les doublons inter-rubriques et les rubriques sans valeur ajoutée doivent être corrigés avant soumission.
- **Critère :** chaque section doit avoir une fonction pédagogique distincte ; toute répétition doit être justifiée par un besoin d'apprentissage explicite.
- **Motif :** réduire la charge cognitive inutile et éviter de faire perdre du temps aux étudiants et aux médecins correcteurs.

### QLT-003 — Déploiement progressif par pilote avant généralisation
- **Décision :** commencer par les fiches d'orientation diagnostique, définir un modèle de référence, auditer un lot représentatif, corriger, puis tester le standard sur un second lot avant généralisation au corpus.
- **Critère de sortie :** aucun défaut éditorial bloquant connu dans le lot ; contrôles automatisés verts ; échantillon relu indépendamment ; limites et incertitudes cliniques explicitement signalées.
- **Prochaine action :** auditer la structure actuelle des fiches d'orientation diagnostique et leurs schémas/tests, sans réécriture massive avant validation du modèle cible.

### 2026-12-25 — Mise à jour de session
- **Agent / session :** ChatGPT, session de travail Optimus.
- **Objectif :** formaliser la nouvelle exigence de qualité avant revue médicale humaine.
- **État initial vérifié :** PR #699 et #702 ouvertes, non fusionnées, mergeable ; #702 contient l'audit qualité statique.
- **Actions et fichiers touchés :** proposition d'ajout de ce journal et du standard qualité dans la branche de documentation ; aucun code applicatif ou contenu médical modifié.
- **Commits / PR :** à renseigner après écriture effective.
- **Tests et checks :** aucun test applicatif exécuté pour une modification documentaire.
- **Décisions / raisons :** QLT-001 à QLT-003 ci-dessus.
- **Risques ou limites :** le standard doit être confronté au schéma réel des fiches d'orientation diagnostique avant d'être appliqué en masse.
- **Prochaine action exacte :** inspecter les fichiers de démarches, leur schéma, les exemples et les tests ; proposer un modèle de fiche sans redondance, puis le valider sur un petit lot.


### 2026-12-25 — QLT pilote « Douleur thoracique » : premier défaut corrigé en PR
- **Agent / session :** ChatGPT, session de travail Optimus.
- **Objectif :** inspecter le pilote réel, repérer un défaut éditorial visible et le corriger avec une non-régression.
- **État initial vérifié :** le modèle partagé `FicheContent` porte un seul champ `objective`. La vue commune `FicheView` affichait toutefois `content.objective` dans deux encadrés successifs.
- **Preuve :** `src/components/demarche/fiche-view.tsx` contenait deux interpolations `{content.objective}`. Le composant sert la vue démarche et la nosographie.
- **Actions et fichiers touchés :** branche dédiée `fix/demarche-objective-duplicate` ; suppression du second encadré d'objectif ; ajout de `scripts/demarche-objective-rendering.test.mjs`.
- **Commits / PR :** PR #703 — https://github.com/TOKYO203/grok-medical-app/pull/703 ; commit de test `43fdd9788ad4acfebdffb676e6570d6484b3e97b`. PR ouverte, draft, non fusionnée.
- **Tests et checks :** test de non-régression ajouté mais non exécuté localement ; aucun workflow PR n'était encore remonté lors de la vérification. Attendre les checks.
- **Décisions / raisons :** un objectif pédagogique doit être affiché une seule fois dans la fiche ; sa répétition dans deux encadrés successifs n'a aucune fonction pédagogique distincte.
- **Risques ou limites :** correction de rendu uniquement ; aucun contenu clinique réécrit ni validé. Le contenu « Douleur thoracique » nécessite encore un audit éditorial et clinique séparé.
- **Constats éditoriaux à examiner ensuite :** dans le pilote, le bandeau « À éliminer d'emblée — les six causes létales » de l'introduction semble répéter les drapeaux rouges affichés en tête de fiche. L'introduction réannonce aussi le plan, déjà explicité par le rail en sept étapes. Vérifier le rendu complet et la valeur pédagogique avant suppression.
- **Prochaine action exacte :** auditer le reste de `private/content/demarches/douleur-thoracique.json` avec une matrice section → fonction → contenu unique → répétitions inter-sections et inter-vues ; vérifier sources et incohérences sans modifier les affirmations médicales sans référence.

### 2026-12-25 — Audit éditorial complet du pilote « Douleur thoracique »
- **Agent / session :** ChatGPT, reprise du chantier Optimus.
- **Objectif :** terminer la matrice éditoriale promise et séparer les corrections éditoriales sûres des questions cliniques à faire valider.
- **État initial vérifié :** PR #703 toujours ouverte/non fusionnée ; CI, Security et E2E du commit `43fdd9788ad4acfebdffb676e6570d6484b3e97b` terminés avec conclusion `success`. Cela ne constitue ni une validation médicale ni une preuve de déploiement.
- **Actions et fichiers touchés :** audit statique de `private/content/demarches/douleur-thoracique.json`, `src/components/demarche/fiche-view.tsx`, `src/routes/demarche.$id.tsx` et `docs/STANDARD-FICHES-COMPLET.md`. Création proposée du rapport `docs/ORIENTATION-DIAGNOSTIC-PILOT-AUDIT.md` dans cette branche.
- **Constats éditoriaux confirmés :** (E1) le callout « À éliminer d'emblée — les six causes létales » répète les six diagnostics de l'objectif affiché en tête ; les drapeaux rouges racine restent distincts car ils apportent signes et conduites. (E2) l'annonce textuelle du plan répète les étapes déjà exposées par `PlanStrip` sur mobile/tablette et `PlanRail` sur desktop. (E3) l'introduction est surchargée ; réévaluer la liste fréquence/risque/bénéfice après E1/E2.
- **Autres constats :** 7 sections, 4 mnémotechniques, 12 flashcards, mindmap, 6 sources racine. Les redondances entre corps, flashcards, mnémotechniques et mindmap sont généralement intentionnelles car les formats sont distincts. La source ACS 2025 renvoie actuellement vers une page de revue générique ; les sources doivent être reliées aux sections après vérification du schéma et des publications exactes.
- **Tests et checks :** audit statique seulement pour le rapport ; aucun test local ni rendu navigateur exécuté dans cette session. Les workflows PR #703 sont verts selon GitHub.
- **Décisions / raisons :** corriger E1/E2 sans toucher aux assertions cliniques ; conserver les redFlags, les supports de rappel et les vues alternatives ; ne pas transformer les questions cliniques en corrections automatiques.
- **Risques ou limites :** les points listés au §4 du rapport exigent une revue médicale. Le statut clinique reste à vérifier selon le contrat propre aux démarches ; ne jamais prétendre à une validation humaine.
- **Prochaine action exacte :** créer une PR dédiée à E1/E2 avec tests ciblés, puis consolider les sources et préparer une fiche de revue médicale structurée.


### 2026-12-25 — PR #704 : déduplication éditoriale de l'introduction
- **Agent / session :** ChatGPT, suite du pilote « Douleur thoracique ».
- **Objectif :** appliquer les deux corrections éditoriales E1/E2 de l'audit, sans réécrire le contenu clinique.
- **État initial vérifié :** PR #703 ouverte/non fusionnée ; sa CI, ses workflows Security et E2E sont verts. PR #704 ouverte, draft, mergeable après correction du format JSON.
- **Actions et fichiers touchés :** `private/content/demarches/douleur-thoracique.json` : suppression du callout d'introduction qui répétait la liste des six causes déjà dans l'objectif ; remplacement de la phrase qui réannonçait le plan par le principe conservé « La gravité passe avant l'étiologie quand la vie est en jeu. ». `scripts/demarche-thorax-editorial.test.mjs` ajouté pour verrouiller ces décisions et la conservation des cinq drapeaux rouges.
- **Commits / PR :** PR #704 — https://github.com/TOKYO203/grok-medical-app/pull/704 ; branche `fix/demarche-thorax-editorial-dedup` ; dernier commit observé après correction du format : `3dcefbdd249489209ff92426cced15838ec45711`. PR #704 cible temporairement la branche #703 afin d'éviter de dupliquer le diff ; après fusion de #703, retargeter #704 sur `main`.
- **Tests et checks :** JSON reparsé avec succès dans le script d'édition ; test de non-régression ajouté mais non exécuté localement ; aucun workflow n'était encore visible pour le dernier SHA au moment de la vérification. Le diff final ne contient que les deux modifications éditoriales et le nouveau test.
- **Décisions / raisons :** le bandeau des six causes n'ajoutait aucune donnée clinique au champ objectif ; les drapeaux rouges sont conservés car ils détaillent les signes et actions. Le rail de plan est déjà rendu par `PlanStrip` et `PlanRail`, donc l'annonce textuelle est supprimée.
- **Risques ou limites :** aucun diagnostic, signe, examen, traitement, dose ou protocole n'a été modifié. Pas de validation médicale humaine revendiquée. La consolidation des sources et la revue clinique restent ouvertes.
- **Prochaine action exacte :** surveiller les checks de #704 ; après fusion de #703, retargeter #704 vers `main`. Poursuivre ensuite la vérification des références et préparer la grille de revue médicale.


### 2026-12-25 — Références officielles vérifiées pour le pilote thoracique
- **Action :** vérification des six références du JSON sur les pages officielles/éditeurs ; liens génériques remplacés par les DOI directs lorsque disponibles.
- **Fichier modifié :** `private/content/demarches/douleur-thoracique.json` sur la branche `fix/demarche-thorax-editorial-dedup` ; six champs `verifiedAt` actualisés au 2026-12-25.
- **Références vérifiées :** AHA/ACC Chest Pain 2021 DOI `10.1161/CIR.0000000000001029` ; ACC/AHA ACS 2025 DOI `10.1161/CIR.0000000000001309` ; ESC ACS 2023 DOI `10.1093/eurheartj/ehad191` ; ACC/AHA Aortic Disease 2022 DOI `10.1161/CIR.0000000000001106` ; ESC/ERS PE (recommandation 2019, publication 2020) DOI `10.1093/eurheartj/ehz405` ; BTS Pleural Disease 2023 page officielle complète.
- **Limites :** les dates `verifiedAt` attestent la vérification bibliographique du lien/métadonnées, pas une vérification affirmation par affirmation. Les errata AHA Chest Pain (2021 et 2023) et ESC ACS (2024) doivent être intégrés à la revue. La recommandation EP identifiée est celle de 2019 ; aucune mise à jour ESC plus récente n'a été identifiée dans les sources officielles consultées, sans prétendre à une recherche exhaustive de toutes les sociétés savantes.
- **Documentation :** addendum ajouté à `docs/ORIENTATION-DIAGNOSTIC-PILOT-AUDIT.md` sur cette branche.
- **Prochaine action :** établir un mapping affirmation → source → section/page, puis faire une revue clinique des algorithmes SCA, EP, syndrome aortique, pneumothorax, tamponnade et rupture œsophagienne.


### 2026-12-25 — Grille de revue médicale du pilote thoracique préparée
- **Objectif :** transformer les points cliniques identifiés en questions vérifiables par le médecin, sans les présenter comme des erreurs établies.
- **Document :** ajout de la section 9 à `docs/ORIENTATION-DIAGNOSTIC-PILOT-AUDIT.md` : triage, ECG/troponines, SCA vs dissection, algorithme EP, syndrome aortique, pneumothorax compressif, tamponnade, rupture œsophagienne, oxygène, biologie, examens et adaptation aux ressources malgaches.
- **Traçabilité :** la grille exige identité/fonction du relecteur, date, SHA/version du contenu, références consultées et décision par point. Aucun statut de validation n'est modifié.
- **Statut :** PR #704 ouverte, non fusionnée ; dernier SHA de contenu clinique connu `622456f235537120eb071ff6bacb821ebc418317`. Patch relu : deux corrections éditoriales, six références bibliographiques actualisées, test ajouté. PR mergeable ; aucun workflow n'était remonté pour le dernier SHA au moment du contrôle.
- **Prochaine action :** surveiller les workflows ; ne pas merger/retargeter avant résolution de la dépendance #703. Préparer la revue médicale sur la version exacte du contenu après CI.


### 2026-12-25 — Reprise et synchronisation des statuts PR
- **État vérifié :** PR #699 ouverte, non fusionnée, non draft, mergeable ; workflows CI, Security et E2E terminés avec succès sur `6a3ea11862da68eb4f17a53da49c551c10b51395`.
- **PR #703 :** passée de draft à « ready for review ». Description mise à jour pour refléter les preuves actuelles. CI, Security et E2E terminés avec conclusion `success` sur `43fdd9788ad4acfebdffb676e6570d6484b3e97b`. PR ouverte, non fusionnée, base `main`, mergeable. Le test ciblé a été ajouté mais son exécution locale n'est pas revendiquée.
- **PR #704 :** toujours draft, ouverte et mergeable ; base `fix/demarche-objective-duplicate`, dépend donc de #703. Aucun workflow PR n'est remonté pour son SHA courant `622456f235537120eb071ff6bacb821ebc418317`. Ne pas la retargeter sur `main` avant fusion de #703, afin d'éviter de mélanger les deux changements et de rendre la dépendance ambiguë.
- **Décision :** aucune fusion effectuée. Les checks verts de #699/#703 ne valent ni validation clinique ni déploiement. Aucun contenu médical n'a été modifié dans cette reprise.
- **Prochaine action exacte :** obtenir la revue/merge de #703 selon les protections du dépôt ; ensuite retargeter #704 sur `main`, attendre ses checks, puis demander une revue médicale humaine sur le SHA final du pilote.


### 2026-12-25 — Contrôle complémentaire des PR et du pilote
- **PR #699 :** commit courant `cc0de6f9059dedcfc5ba63f0a3b1fd3e56db3b80`, base `main`, ouverte/non fusionnée, non draft, mergeable. Workflows CI, Security et E2E terminés avec conclusion `success` sur ce SHA.
- **PR #703 :** commit courant `43fdd9788ad4acfebdffb676e6570d6484b3e97b`, base `main`, ouverte/non fusionnée, prête pour revue, mergeable. Workflows CI, Security et E2E terminés avec conclusion `success`. Un Deploy Preview Netlify est signalé prêt dans les commentaires de la PR : `https://deploy-preview-703--cheerful-otter-56f2b3.netlify.app`. Cela n'est pas une validation visuelle effectuée par cet agent.
- **PR #704 :** commit courant `622456f235537120eb071ff6bacb821ebc418317`, base `fix/demarche-objective-duplicate`, ouverte/non fusionnée, draft, mergeable. Fichiers changés confirmés : le JSON de la démarche thoracique et son test éditorial. Aucun workflow PR n'est associé à ce SHA. La dépendance sur #703 doit être conservée jusqu'à fusion de #703 ; ensuite seulement, retargeter #704 sur `main` et attendre les checks.
- **Relecture du diff #704 :** les modifications restent limitées à la suppression du callout redondant, la suppression de la phrase qui réannonce le plan, la conservation du principe « La gravité passe avant l'étiologie quand la vie est en jeu », la mise à jour des six références bibliographiques et l'ajout du test. Les cinq éléments racine `redFlags` sont protégés par le test. Aucune assertion diagnostique ou thérapeutique n'a été réécrite.
- **Périmètre d'exploitation :** les notifications Vercel ne sont pas utilisées comme critère de ce chantier, conformément à la consigne utilisateur de ne pas traiter Vercel pour le moment. Les contrôles CI/Security/E2E GitHub et le preview Netlify disponible sont consignés séparément.
- **Prochaine action exacte :** demander la revue humaine de #703 ; ne pas fusionner automatiquement. Après fusion effective, retargeter #704, vérifier que son diff ne contient que ses deux fichiers attendus, puis exécuter/consulter ses contrôles. Avant toute revue médicale, compléter le mapping affirmation → section → source exacte → page/recommandation, sans inventer de correspondance.


### 2026-12-25 — Défaut du contrôle de sources confirmé, PR #705
- **Constat confirmé par lecture du code et d'une fiche canonique :** `scripts/content-quality-check.mjs` conditionnait le contrôle des sources à `obj.status`, alors que les fiches pathologies/signes utilisent `kind` (`pathology` / `sign`) et `reviewStatus`. Une fiche canonique pouvait donc échapper au contrôle de présence des sources.
- **Modification proposée :** PR #705 — https://github.com/TOKYO203/grok-medical-app/pull/705 ; branche `fix/content-quality-kind-discriminator`, base `main`, commit `42a00ed10a307912aaa863d5b58a4a359208f186`. Le validateur reconnaît désormais les deux valeurs canoniques de `kind` et exige un tableau `sources` non vide. Le contrôle obsolète `status === "published"` / `reviewedBy` a été retiré plutôt que de le remplacer par un statut supposé.
- **Tests ajoutés :** cas pathology sans source (échec attendu), sign sans source (échec attendu), fiche avec source (succès attendu), JSON non-fiche (succès attendu). Les tests n'ont pas été exécutés localement.
- **Checks au premier contrôle :** CI, Security et E2E déclenchés mais encore en file d'attente ; ne pas annoncer de succès avant lecture de leur conclusion.
- **Limite :** ce contrôle garantit seulement la présence d'une référence. Il ne vérifie ni l'autorité, ni l'actualité, ni la correspondance de chaque affirmation avec une source. Aucune validation clinique n'est produite.
- **Périmètre :** aucun contenu médical, paiement, licence ou flux commercial modifié.
- **Prochaine action :** surveiller les trois workflows de #705, corriger tout échec, puis demander revue. Ne pas fusionner automatiquement.


### 2026-12-25 — Résultat CI initial #705 et correction
- **Échec observé sur le premier SHA #705** `42a00ed10a307912aaa863d5b58a4a359208f186` : CI a échoué au lint sur une clé d'objet calculée mal parenthésée dans le test ; E2E a échoué sur le même fichier avec `SyntaxError: Unexpected template string`. Le build de production Cloudflare a réussi. Security a réussi.
- **Correction poussée** : syntaxe de propriété calculée corrigée (`[templateString]:`) et création des dossiers de fixture simplifiée avec `dirname(target)`. Nouveau SHA #705 : `622f8ab96fc4c12718efbfb9531ffc0355f878ec`.
- **Statut** : les workflows du nouveau SHA n'étaient pas encore remontés au moment de cette note. Ne pas reprendre les échecs du SHA précédent comme état final, mais ne pas annoncer de réussite avant les nouveaux résultats.
- **Leçon QA** : le contrôle CI a bien détecté un défaut introduit par notre test ; le test n'est pas considéré comme validé tant que le nouveau run n'est pas vert.


## Journal — 2026-12-25 — poursuite de l'audit du pilote douleur thoracique

- Audit complémentaire des mnémotechniques et flashcards réalisé sur le contenu de la branche `fix/demarche-thorax-editorial-dedup`.
- Addendum ajouté dans `docs/ORIENTATION-DIAGNOSTIC-PILOT-AUDIT.md` : commit `9184a12fe51cb478916156fec3fa1e453df88b2f` (branche `docs/agent-handoff-traceability`, PR #699).
- Constats consignés : hétérogénéité linguistique de DANGER, ambiguïté terminologique de 3 E, précision à améliorer pour AIR, granularité à revoir pour fc-02/fc-05/fc-07/fc-08/fc-11.
- Aucun contenu clinique du JSON n'a été modifié pendant cette étape ; les questions de terminologie, sémiologie et traitement restent réservées au médecin relecteur.
- PR #704 : head `11b18ee974d6d9ecaa9f58c2f142acd3333f29c7`, ouverte, draft, base `fix/demarche-objective-duplicate`; aucun workflow GitHub Actions retourné pour ce SHA lors de la vérification. Ne pas marquer ready ni fusionner sans contrôles.
- PR #699 reste ouverte et non fusionnée ; la mise à jour documentaire est donc toujours hors de `main`.


## Journal — 2026-12-25 — traçabilité documentaire du pilote douleur thoracique

- Vérification du schéma : `FicheSection.sources[]` est un champ natif défini dans `src/core/demarche.ts`; le composant `SectionSources` l'affiche au pied de chaque section.
- PR #704 : bibliographie racine dotée d'identifiants `s1`–`s9`, références associées aux sept sections, ajout de trois références spécifiques (ESC 2025 myocardite/péricardite, WSES 2019 perforation œsophagienne, plan national TB Madagascar 2022–2026).
- PR #704 : test de non-régression ajouté pour exiger une source par section et vérifier la cohérence des identifiants et des URLs HTTPS.
- Head PR #704 : `5a1188df77d5055ea133eb7c83a1fb0b73ada8d9`. PR ouverte, draft, base `fix/demarche-objective-duplicate`, mergeable selon le snapshot GitHub ; aucun workflow GitHub Actions retourné pour ce SHA. Tests non exécutés localement.
- Limite : le rattachement est sectionnel, pas affirmation par affirmation ; la lecture des passages précis et la validation clinique restent obligatoires.
- Head PR #699 avant cette entrée : `db7e057bbffb7a7c07ef6bcd6abc1b6ca048cc48`. La présente mise à jour documentaire crée un nouveau commit sur la même branche.
- État des autres PR vérifié : #702 ouverte/draft ; #703 ouverte/ready ; #705 ouverte/ready. Aucune PR n'a été fusionnée par cette intervention.


## Correctif de suivi — PR #704 (2026-12-25)

- Le test de traçabilité avait une expression régulière HTTPS incorrectement échappée ; corrigée dans le commit `7816ada5873b499bd5d2f55c5474a4b4a762cef6`.
- Vérification du JSON après correction : 9 sources racine avec identifiants uniques ; les 7 sections ont respectivement 1, 1, 4, 8, 7, 6 et 7 références de section.
- Head actuel PR #704 : `7816ada5873b499bd5d2f55c5474a4b4a762cef6`, ouverte, draft, mergeable selon le snapshot GitHub, base `fix/demarche-objective-duplicate`.
- Aucun workflow GitHub Actions n'est retourné pour ce SHA ; les tests ne sont pas déclarés exécutés.
- PR #704 reste non fusionnée et ne doit pas être marquée ready avant vérification des checks et revue du rendu.


## Journal — 2026-12-25 — revue clinique approfondie et hygiène du diff

### PR #704 — pilote douleur thoracique
- Head actuel : `ed1015277486dde924ee2a52bd008e116732710d`, branche `fix/demarche-thorax-editorial-dedup`, base `fix/demarche-objective-duplicate`.
- La réindentation excessive du JSON a été corrigée sans modifier les données : sérialisation contrôlée reproduisant exactement le formatage de `main`, puis contrôle parse/sérialisation de l'équivalence structurelle.
- Taille du JSON : 60 974 → 57 090 caractères ; 1 547 → 1 253 lignes. Patch JSON : environ 50 156 → 19 847 caractères.
- La PR reste ouverte, draft, mergeable. Aucun workflow Actions n'a été retourné pour le nouveau SHA ; les tests ne sont pas déclarés exécutés.
- Description de la PR actualisée pour documenter la réduction du bruit de diff et les limites.

### PR #708 — audit des affirmations cliniques
- Head actuel : `a6bde60f3a54f653dad64828b7964cbd7f47bed3`, branche `audit/thorax-clinical-claims`, base `fix/demarche-thorax-editorial-dedup`.
- Audit étendu à la conduite à tenir, aux red flags, aux mnémoniques et aux flashcards.
- Points bloquants documentés : interdiction absolue des antithrombotiques (fc-11), formulation « datent l'atteinte myocardique » pour les troponines, seuil clinique de décompression du pneumothorax, formulations thérapeutiques absolues.
- Autres actions : séparer les red flags EP et pneumothorax ; préciser l'imagerie de perforation œsophagienne et les protocoles d'angio-TDM ; revoir DANGER/AIR et scinder plusieurs flashcards composites.
- Aucun contenu clinique du JSON n'a été modifié sur la base de cet audit. Les décisions restent à arbitrer par un médecin senior.
- PR ouverte, draft, mergeable. Aucun workflow Actions retourné pour ce SHA ; audit documentaire seulement.

### Checks et état des PR
- #703, SHA `43fdd9788ad4acfebdffb676e6570d6484b3e97b` : CI, Security et E2E terminés avec succès.
- #705, SHA `6f8691dec08946650b94a1a67e546730fdc934a4` : CI, Security et E2E terminés avec succès.
- #703, #704, #705, #708, #699 et #702 sont toujours ouvertes et non fusionnées au contrôle.
- #704 dépend toujours de #703 ; #708 dépend de #704. Ne pas retargeter ni fusionner avant résolution des dépendances.
- Aucun test local n'a été exécuté dans cette session ; ne pas confondre succès CI sur #703/#705 avec validation des changements #704/#708.
- Aucun statut de validation médicale ne doit être modifié. Aucun paiement, licence, Vercel ou déploiement n'a été traité.


### 2026-12-25 — Consommation GitHub : consignes d'usage raisonné pour les agents
- **Source examinée :** export de facturation fourni par le propriétaire, 161 lignes du 01/12 au 25/12/2026, plus vue synthétique Billing.
- **Résultat recalculé :** export = 29,880038 USD brut et 0 USD net ; Actions Linux = 29,742000 USD brut, stockage Actions = 0,004659 USD, Sandbox Linux = 0,098846 USD, Sandbox mémoire = 0,034533 USD. Chaque ligne exportée a un net de 0 USD.
- **Écart à conserver visible :** la vue synthétique indiquait 29,86 USD brut et 29,86 USD d'utilisation incluse ; l'export détaillé recalculé totalise environ 29,88 USD. Écart d'environ 0,02 USD, possiblement lié à la période, à l'actualisation ou à l'arrondi ; non résolu.
- **Action documentaire :** ajout de `docs/GITHUB-ACTIONS-COST-GUIDANCE.md` ; mise à jour du protocole d'onboarding afin que chaque agent le lise avant de lancer des suites de tests ou des workflows coûteux.
- **Règle de fond :** réduire les déclenchements et reruns inutiles, choisir les contrôles proportionnés, inspecter les filtres de workflow et les SKU ; ne jamais désactiver les contrôles de sécurité, les tests requis ou les protections de branche pour économiser.
- **Limites :** relevé historique ; le net nul vaut pour les lignes transmises et ne garantit pas la gratuité d'une consommation future. Les SKU Sandbox sont distincts d'Actions. Aucun workflow ni réglage de facturation n'a été modifié.
- **Prochaine action :** les agents doivent consulter ce guide avant toute tâche à forte consommation et signaler les déclenchements redondants repérés, sans modifier les workflows sans audit ciblé.


### 2026-12-25 — Optimisation ciblée du workflow E2E
- **Objectif :** réduire les minutes Actions sans diminuer la couverture de tests.
- **Constat vérifié sur `main` :** `ci.yml` exécute déjà `npm run typecheck` et `npm run lint` dans la suite bloquante ; `e2e.yml` répétait ces deux contrôles avant Playwright.
- **Action :** PR #712, https://github.com/TOKYO203/grok-medical-app/pull/712, branche `perf/e2e-remove-duplicate-static-checks`, SHA `3e6842789e96f329b8c5e3296af392526a107b30`. Suppression des deux étapes redondantes uniquement ; installation des dépendances, Chromium, Playwright et rapport 7 jours conservés.
- **État vérifié :** PR ouverte, draft, non fusionnée, mergeable. Aucun workflow de PR n'était encore retourné lors de la vérification ; validation CI/E2E en attente.
- **Économie attendue :** éviter une seconde exécution du typecheck et du lint par push/PR. Ne pas annoncer de montant économisé avant mesure des durées réelles.
- **Risque / garde-fou :** CI reste responsable des contrôles statiques bloquants ; E2E conserve son job Playwright indépendant. Vérifier les checks avant de passer la PR en revue.
- **Périmètre :** aucun contrôle de sécurité, test E2E, protection de branche, flux de paiement/licence ou paramètre de facturation supprimé/modifié.


## Journal — 2026-12-26 — reprise issue #636, spécialités, aperçus et crédits

### Coordination et contrôle qualité du contenu
- Lecture de `AGENTS.md`, `AGENTS.project.md` sur la branche de la PR #709, `docs/AGENT-ONBOARDING.md`, `docs/AGENT-HANDOFF.md`, `docs/PRODUCT-QUALITY-STANDARD.md` et `docs/GITHUB-ACTIONS-COST-GUIDANCE.md` avant les modifications.
- Audit de la PR #705 : le validateur teste `obj.kind === "sign"`, mais le schéma réel `SigneItem` (`id/category/disease/signs/...`) ne contient pas `kind`. Les fiches Signes réelles passent donc sans validation de présence de sources ; la fixture de test synthétique ajoute artificiellement `kind: sign`. Reproduction ciblée : `isMedicalFiche=false`, aucune erreur, exit 0 sur une fiche de forme réelle sans sources.
- Commentaire de coordination publié sur #705 ; aucun fichier de la branche d'un autre agent modifié. Le contrôle complet `npm run content:check` sur 346 fiches n'a pas été exécuté dans cette session (clone local bloqué par l'absence de résolution réseau). Ne pas intégrer le checker à la CI tant que le discriminant est corrigé et le baseline complet établi.

### Issue #636 — audits en lecture seule et corrections non cliniques
- Collisions de slugs : 9/9 présents dans le manifeste Pathologies et le catalogue Signes ; 18 fichiers, schémas et parcours distincts. Pas de suppression/renommage proposé. Tableau des titres, spécialités, chapitres et références entrantes publié sur l'issue.
- Aperçus : les 9 fiches Pathologies sont `available` ; l'API `/content/previews/{slug}.json` donne priorité à Pathologies, mais `src/routes/signes.tsx` ne demande aucun aperçu. Verdict : ambiguïté API latente, pas de bug utilisateur Signes confirmé. Cache public 60/300 ; recommandation future d'URL typée pour les aperçus Signes.
- Programme 2025 : section Chirurgie spécialisée = 61 entrées, numérotées jusqu'à 65 ; lacunes 11, 37, 38, 42. Aucun document officiel 2025 daté/versionné retrouvé ; la copie Scribd n'est pas une source officielle. Aucun item inventé ni modification du référentiel.
- Images nosographie : 22 entrées de crédits, 20 fichiers locaux ; 14/15 pages Commons vérifiées, Rawpixel (2) et Flickr (4) non prouvés au niveau de chaque média, StockSnap CC0 appuyé par la politique générale du site. `chirurgie.jpg` était inutilisé ; la référence Neurologie est obsolète/non utilisée. Aucune licence non vérifiée déclarée confirmée.
- Livre des signes : 14 images et 14 fichiers ; sources Commons consultées ; 3 liens CC0 HTTP, 3 liens de licence vides pour domaine public (conservés vides, avec lien de preuve Commons dans le Markdown), 1 auteur générique remplacé par une attribution prudente CDC/Dr Thomas F. Sellers/Emory University. Le générateur télécharge des miniatures Commons jusqu'à 1 100 px ; le texte « sans modification » était imprécis.
- Références officielles consultées : Faculté de Médecine Antananarivo, PDF IQ 2021 (pas la version 2025) ; politique Rawpixel et licence StockSnap. Aucun actif image téléchargé/remplacé.

### PR créées ou finalisées pendant la reprise
- #715, SHA `8d7585285854c545c8514c555883adba3f8c98ff` : 10 decks Neurologie `Clinique → Neurologie`, deck racine Urgences `Aigu → Urgences`, test et décision. CI/Security/E2E 3/3 success ; ready ; aucun contenu clinique modifié.
- #716, SHA `8bbe002b507a75f0ac0168782d133836f95aea7c` : déplacement du bloc Dates à la fin de `public/nosographie/CREDITS.md`, sans changer crédits ou licences. CI/Security/E2E 3/3 success ; ready.
- #718, SHA `10f274bf354a9d278282c9dff4d91e0d10284ccc` : `samePrimarySpecialty()` réutilise le groupe canonique pour choisir le cas suivant ; tests ciblés et décision. CI/Security/E2E 3/3 success ; ready.
- #720, SHA `539addc4394f6f11a2b573646bbf79d4fbd8ea83` : mapping exact `Chirurgie viscérale → chirurgie.jpg`, test ajouté au script `npm test`, liens CC0 normalisés HTTPS, attribution de l'ictère clarifiée, crédits Markdown liés à la preuve et garde-fous renforcés. CI/Security/E2E encore en cours au dernier contrôle ; draft.
- Aucun merge, push direct sur `main`, déploiement ou changement de paiement. Les workflows des PR ont été déclenchés automatiquement ; aucun rerun manuel effectué.

### Risques et prochaines actions
- Poller les workflows CI/Security/E2E de #720 sur le SHA `539addc...`; ne passer ready qu'après trois succès et revue du diff.
- Coordonner avec l'auteur de #705 le discriminant Signes réel, puis exécuter `npm run content:check` sur l'ensemble du corpus avant toute intégration CI ; si le baseline reste rouge/incertain, documenter sans bloquer la CI.
- Demander à la Faculté le PDF officiel 2025 pour les items 11/37/38/42 ; ne pas utiliser Scribd comme source.
- Obtenir les pages primaires Flickr/Rawpixel pour les actifs concernés ; conserver les licences comme non vérifiées jusqu'à preuve. Vérifier la page Commons Gastro inaccessible et décider du retrait/annotation du crédit Neurologie obsolète après la PR #716.
- Recontrôler les PR et checks au moment de la prochaine reprise. Aucune validation médicale humaine n'a été réalisée par cet agent ; les fiches restent `pending-medical-review`.

## Journal — 2026-12-26 — rafraîchissement final des statuts PR

- PR #720 : les trois workflows du SHA `539addc4394f6f11a2b573646bbf79d4fbd8ea83` sont terminés avec succès ; PR passée ready for review. Aucun merge.
- PR #716 : après retrait de l'entrée Neurologie non utilisée dans `public/nosographie/CREDITS.md`, head `b990962df829d8d477c0143ec814721035f7a6e5`, PR reconvertie en draft pendant que CI/Security/E2E sont en file d'attente. Aucun merge.
- PR #715 et #718 restent ready avec 3/3 checks success sur leurs SHA consignés ci-dessus. PR #699 reste ouverte ; aucun workflow n'a été retourné sur les derniers commits du journal de handoff. PR #705 reste ready et ses checks sont verts, mais le faux négatif de schéma Signes décrit plus haut demeure à corriger.
- Ce rafraîchissement est documentaire ; aucun test manuel ni rerun workflow déclenché. Vérifier le head GitHub réel au prochain passage, car le commit de mise à jour du présent fichier fait lui-même avancer la tête de #699.


## Journal — 2026-12-26 — fusions autorisées et actualisation des branches

- À la demande explicite du propriétaire, les PR #715, #720, #716 et #718 ont été fusionnées en squash, dans cet ordre. Commits de merge sur `main` : #715 `b79eff1ac914a28e07120bba59858cf9d925a044`; #720 `7ccfdd9baa99f76496c06bebcf0c93bba2a9a932`; #716 `3898efe3768f91627e310f3e39d97192e21e0b6f`; #718 `604af8e74d69b02352b7d52d3440ceea9c3f0570`.
- Pour chaque PR, les 4 contrôles obligatoires de la protection de `main` ont été vérifiés verts avant fusion. Les checks neutres Netlify et le check Vercel externe ne sont pas traités comme échecs de livraison, conformément à OPS-8 ; aucune protection n'a été contournée.
- PR #706, #707, #709 et #711 : branches actualisées avec un commit de merge dont le premier parent est la tête `main` `c51107026ebbbf9cefe97628ac8e0de7fad5992c`, afin de préserver les modifications existantes et d'obtenir des checks sur la base courante. Leurs nouveaux workflows sont à recontrôler avant fusion.
- PR #710 fusionnée après vérification des 4 contrôles requis verts ; commit de merge `c51107026ebbbf9cefe97628ac8e0de7fad5992c`.
- PR #699 : cette mise à jour de handoff est en cours d'ajout à la branche de la PR ; recontrôler son nouveau head et ses workflows avant fusion.
- PR #705 reste volontairement non fusionnée malgré les checks verts : son contrôle de sources ignore encore les vraies fiches Signes du schéma canonique. Ne pas fusionner tant que le faux négatif et le baseline complet ne sont pas corrigés.
- Aucun push direct sur `main`, aucune fusion sans les contrôles obligatoires, aucun changement de paiement, aucun déploiement initié. Les statuts `pending-medical-review` restent inchangés ; aucun PASS structurel n'est assimilé à une validation clinique.


## Journal — 2026-12-26 — dernières fusions

- PR #706 fusionnée en squash : `7e1bbaea6cc7772ed143796f1b386e6fb8183754`.
- PR #707 fusionnée en squash : `90df390b41d3f73c5404ca0c9ab57b3373c40ed6`.
- PR #709 fusionnée en squash : `89ff7c83187f557bf0f1ce7e7a6a5db84ebfce8a`.
- PR #711 fusionnée en squash : `c338ab4489a419248ae08fed487deb43cde68ba5`.
- Ces quatre fusions ont été faites après vérification des quatre contrôles obligatoires et du workflow E2E sur la tête actualisée de chaque PR.
- La tête `main` après ces fusions est `c338ab4489a419248ae08fed487deb43cde68ba5`. La PR #699 est actualisée sur cette base ; ses nouveaux checks doivent être terminés avant fusion.
- #705 reste volontairement ouverte : les fiches Signes canoniques échappent au contrôle de présence des sources. La correction doit utiliser le schéma réel et un baseline complet, sans déclarer une validation médicale.


### 2026-12-26 — Vérification croisée de l'état GitHub
- **Agent / session :** ChatGPT, reprise Optimus.
- **Objectif :** corriger les divergences entre le handoff et l'état GitHub réel avant de poursuivre les fusions.
- **État initial vérifié :** `main` = `c338ab4489a419248ae08fed487deb43cde68ba5`. #706 et #707 sont fusionnées. #709 et #711 sont encore ouvertes malgré une ancienne version du tableau qui les disait fusionnées. #699 est ouverte et à jour du contenu de `main`.
- **Actions et fichiers touchés :** actualisation de la synthèse §3 pour distinguer les PR ouvertes/fusionnées, noter les SHA et préciser les checks réellement observés. Aucun code applicatif ni contenu médical modifié.
- **Commits / PR :** mise à jour de `docs/AGENT-HANDOFF.md` sur la branche `docs/agent-handoff-traceability`, PR #699.
- **Tests et checks :** checks-run GitHub consultés sur les HEAD de #699, #705, #709, #711, #717, #719 et #721. Les quatre checks requis sont verts sur ces HEAD ; #705/#709/#711/#717/#719 ont des bases anciennes ou des problèmes de diff à résoudre. Le statut combiné de #699 indique Vercel en échec pour limite de déploiement et Netlify preview en succès ; aucune protection n'est contournée.
- **Décisions / raisons :** GitHub reste la source de vérité sur les états de fusion. Les checks requis et les statuts externes sont consignés séparément.
- **Risques ou limites :** l'état peut évoluer immédiatement ; les PR avec bases anciennes doivent être revalidées après synchronisation. Le statut Vercel ne doit pas être dépanné dans le périmètre courant.
- **Prochaine action exacte :** vérifier la protection de branche pour #699 sans la contourner ; confirmer les PR devenues sans diff net (#709/#711), puis reprendre #713/#717/#719 dans l'ordre de dépendance.

### 2026-12-26 — Synchronisation sécurité et rectification des fusions
- **Agent / session :** ChatGPT, reprise Optimus.
- **Objectif :** corriger l'instantané du handoff et remettre à jour deux PR de sécurité.
- **État initial vérifié :** #709 et #711 étaient déjà fusionnées selon leurs champs GitHub `merged=true` et leurs SHA de merge. Leurs états étaient mal reflétés par un précédent relevé paginé. #699 reste ouverte ; son HEAD est à jour du contenu de `main`, avec quatre checks requis verts et un statut externe Vercel en échec de limite de déploiement.
- **Actions et fichiers touchés :** mise à jour de la synthèse §3 ; synchronisation des branches #697 et #698 avec `main` sans conflit sur leurs fichiers modifiés. #697 touche la parité des gardes d'activation H3/TanStack ; #698 le fail-closed du budget IA global. Aucun checkout, webhook, achat ou flux de livraison commerciale modifié.
- **Commits / PR :** handoff sur #699 ; #697 HEAD `b9153b191bfb15f03846e60ee712792691a0100b` ; #698 HEAD `8c1a9daf539f6ae4d7ba3304ae4c95a74b3a3d98`.
- **Tests et checks :** anciens HEAD de #697/#698 avaient les quatre checks requis verts ; nouveaux workflows déclenchés après synchronisation, résultats à attendre. #699 : CI, Security, Build et E2E verts sur `d3357eef32db3bedb3a231b4ace61dc6df6d0164`; statut Vercel en échec, Netlify preview verte.
- **Décisions / raisons :** aucune fusion ne sera forcée contre une protection de branche. Les statuts de checks GitHub et les statuts externes de déploiement sont distingués.
- **Risques ou limites :** #705 reste non fusionnable en l'état ; #713 est traité par un autre agent ; #717/#719 ont des bases anciennes ; la limite Vercel est hors périmètre.
- **Prochaine action exacte :** attendre les nouveaux checks de #697/#698 et l'état final de #699 ; ne fusionner que si GitHub autorise la fusion sans contournement.

### 2026-12-26 — Fusion sécurité et revue du budget IA
- **Agent / session :** ChatGPT, reprise Optimus.
- **Objectif :** terminer une PR de sécurité et éviter une régression transversale dans une seconde.
- **État initial vérifié :** #697 synchronisée sur `main`, quatre checks requis et E2E verts ; #698 également verte sur ses checks, mais à revoir fonctionnellement.
- **Actions et fichiers touchés :** fusion de #697 en squash ; revue du code de #698 et commentaire bloquant sur le mauvais niveau d'application du fail-closed. Actualisation du tableau §3.
- **Commits / PR :** #697 merge commit `724adf16b6c9faa8fb8e951991e2caef1171f584`. #698 non fusionnée ; commentaire de revue ajouté.
- **Tests et checks :** #697 CI/Security/Build/E2E tous verts avant fusion. #698 checks requis et E2E verts, mais ces checks ne couvrent pas le comportement réel de `consumeGlobalBudget()`.
- **Décisions / raisons :** conserver le rate-limit IP générique indépendant du budget IA global ; aucun endpoint paiement ne doit être bloqué par un changement hors périmètre.
- **Risques ou limites :** #698 peut fail-open sur le budget global tout en fail-closed sur tous les rate-limits génériques ; ne pas fusionner tant que le code et les tests ne sont pas corrigés.
- **Prochaine action exacte :** attendre la correction de #698 ; mettre à jour la branche de #699 avec le merge commit #697 et revalider les checks avant fusion.


### 2026-12-26 — Revue indépendante du handler de contenu protégé (#726)
- **Agent / session :** ChatGPT, revue technique Optimus.
- **Objectif :** vérifier la séparation du handler HTTP protégé, l'ordre authentification/lecture, la sanitisation QCM et les en-têtes de cache.
- **État initial vérifié :** `main` = `7cf17d996ed3dafa7f02700e19c95c6d62e903ed`; PR #726 ouverte, HEAD `0d28e39a798a809e7cbae0023ce1a96ef3f72ab9`, base à jour (9 commits ahead, 0 behind).
- **Actions et fichiers touchés :** revue en lecture seule des 7 fichiers de la PR ; aucun fichier de code modifié. Revue GitHub de type COMMENT publiée (ID `6513902794`).
- **Tests et checks :** CI, Security et E2E réussis sur le HEAD exact `0d28e39a798a809e7cbae0023ce1a96ef3f72ab9`. Vérification du handler : familles/fichiers invalides rejetés avant authentification ; authentification avant toute lecture privée ; réponses fail-closed ; sanitisation des catalogues QCM ; `jsonResponse` conserve `Cache-Control: private` et `Vary: Authorization, Cookie`.
- **Décision :** aucun défaut bloquant identifié dans le périmètre examiné. La revue COMMENT ne vaut pas approbation humaine ni validation clinique ; aucune fusion effectuée.
- **Risques ou limites :** aucune revue humaine distincte enregistrée au moment du contrôle ; recharger le HEAD et les checks avant fusion.
- **Prochaine action exacte :** attendre la revue humaine appropriée et vérifier les protections de branche ; ne fusionner que si GitHub autorise la fusion sans contournement.

## Journal — 2026-12-26 — lot de qualité et sécurisation

- **Agent / session :** ChatGPT, reprise Optimus.
- **Objectif :** terminer les travaux techniques et éditoriaux réalisables en interne avant toute revue humaine.
- **Actions :**
  - Sécurisation QCM : limite du corps HTTP en octets UTF-8 sur flux, annulation à 4 KiB, rejet UTF-8 invalide (#723).
  - Contrôle source du corpus par le discriminant canonique `kind` et test sur le corpus réel (#724).
  - Correction du double rendu de l'objectif pédagogique (#728).
  - Restauration des tests E2E de routes et de reprise de cas, de la reprise de synchronisation et des garde-fous de cycle de vie après changement de compte (#730).
  - Consolidation du pilote thoracique avec audit source–affirmation, correction des formulations à risque et tests de non-régression (#732).
  - Correctif d'hydratation du cas clinique et reprise des 15 tests E2E mobile sur cinq écrans et trois largeurs (#738 ; ancienne #733 fermée).
  - Revue complémentaire de #698 : détection du fail-open réel dans `consumeGlobalBudget`; correction fail-closed, validation Upstash et plafond quotidien strict (#734). #698 fermée.
  - Reconstruction des workflows de scan secrets et de restauration DB avec tests (#735). #701 fermée.
  - Correction CSP minimale pour les vignettes Wikimedia (#736). #688 fermée.
  - Intégration des planches SVG duotone pour les 30 spécialités, avec tests de distinction Neuro/Psychiatrie et conservation des vues Fiches/Signes (#737). #667 fermée.
  - Fermeture de #672 après comparaison démontrant une régression clinique structurelle (red flags/sources supprimés).
  - Centralisation des décisions et de l'état dans `docs/DECISIONS.md` et `docs/PROJECT-STATUS.md`.
- **Contrôles :** les HEADs #721, #723, #724, #726, #728, #730, #732, #734, #735, #736, #737 et #738 ont CI/Security/E2E verts. La branche documentaire #739 a un HEAD plus récent dont les workflows doivent être confirmés après ce commit.
- **Limites :** aucune fusion ni aucun déploiement production ; aucune revue humaine ; les 346 fiches restent en attente de validation médicale signée.
- **Prochaine action exacte :** vérifier les workflows du HEAD final #739, puis effectuer une dernière revue interne croisée des PR et préparer le paquet de revue humaine. La revue humaine reste la dernière étape.

