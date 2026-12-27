# Optimus — état du projet

> Tableau de bord opérationnel vivant. Il centralise les travaux réalisés, les PR, les SHA testés, les limites connues et les prochaines actions. Mettre à jour à chaque lot significatif.
>
> **Dernière mise à jour : 2026-12-27**  
> **Dépôt :** `TOKYO203/grok-medical-app`  
> **Production :** Cloudflare Worker — https://optimus.carabin.workers.dev  
> **Règle de livraison :** les fusions sont autorisées explicitement ; le déploiement Cloudflare doit être déclenché manuellement avec confirmation. Les contrôles automatisés ne remplacent ni la revue humaine du code ni la validation médicale.

## 1. Synthèse exécutive

| Domaine | État | Commentaire |
|---|---|---|
| Fondations techniques et sécurité | Consolidées sur le lot courant | Tests HTTP Premium, budget IA fail-closed, CSP et contrôles de synchronisation intégrés ; post-merge CI/Security/E2E et déploiement Worker du commit #762 réussis. |
| Qualité éditoriale et pédagogique | Pré-revue terminée pour le pilote | Le pilote « Douleur thoracique » est prééditorialisé et documenté ; validation médicale humaine toujours en attente. |
| Validation médicale humaine | À organiser | L'audit #702 a identifié 346 fiches en attente de revue : 236 pathologies et 110 signes. |
| UX et parcours produit | En consolidation | Atlas SVG duotone, reprise mobile des catalogues, hydratation des pages et tests de viewport intégrés ; audit visuel et smoke tests restent à faire. |
| Illustrations et licences | En consolidation | Atlas SVG duotone intégré ; retrait des 20 anciennes photos raster inutilisées encore à finaliser via #744. |
| Documentation et traçabilité | En progression | `docs/DECISIONS.md`, `docs/AGENT-HANDOFF.md` et ce tableau de bord sont les références de suivi. |

## 2. Travaux fusionnés dans main

| PR | Sujet | Portée |
|---|---|---|
| #699 | Relais inter-agents et standard de pré-revue | Fusionnée ; règles de coordination, handoff et standard qualité. |
| #710 | Pack de revue clinique | Fusionnée ; prépare la revue humaine, sans valider médicalement les fiches. |
| #715 | Normalisation des spécialités neurologie/urgences | Fusionnée. |
| #716 | Réconciliation des crédits d'illustrations | Fusionnée. |
| #718 | Sélection du cas suivant selon la spécialité canonique | Fusionnée. |
| #720 | Couverture chirurgie viscérale et crédits d'illustrations | Fusionnée. |
| #742 | Sécurisation des handlers HTTP QCM et contenu Premium | Commit `ff9cf81` ; auth avant lecture, cache privé, quota et non-divulgation des réponses. |
| #746 | Audit qualité produit | Commit `d395db1` ; 346 fiches restent en attente de revue médicale signée. |
| #748 | Récupération mobile Bibliothèque/Signes | Commit `d38d1f2` ; deux scénarios E2E de reprise réseau. |
| #749 | Manifeste et tableau de bord | Commit `1452586` ; manifeste public, SEC-CONTENT-1, PROJECT-STATUS et handoff. |
| #750 | Synchronisation post-fusion du tableau de bord | Commit `2b7596a` ; enregistre la fusion #749 et les contrôles post-merge. |
| #751 | Contrôle des sources des fiches canoniques | Commit `6fe7549` ; contrôle `kind=pathology/sign`, fixtures et corpus réel. |
| #756 | Atlas de spécialités SVG duotone | Commit `91ce709` ; planches originales, mapping dédié et distinction Neurologie/Psychiatrie. |
| #762 | Lot interne qualité, sécurité et mobile | Commit `1616aff` ; budget IA fail-closed, workflows CI/sécurité/DB, CSP Wikimedia, déduplication objectif, hydratation Bibliothèque/cas, synchronisation sûre et tests E2E. |

### Décisions et lots documentés

- **BUG-1 (2026-12-16)** : sécurisation du rendu des démarches lorsque les étapes Premium ne sont pas chargées ; état de récupération en cas d'échec.
- **BUG-2 (2026-12-16)** : normalisation de `verificationNotes` dans 122 fiches de nosographie ; journal de contrôle du rendu des 366 pages.
- **CAT-1 (2026-12-26)** : harmonisation des spécialités de 16 decks neurologie/urgences.
- **UX-IMG-2 (2026-12-26)** : traçabilité des licences et attributions du livre Signes.
- **UX-CASE-1 (2026-12-26)** : sélection du cas suivant à partir de la spécialité canonique.
- **SEC-CONTENT-1 (2026-12-26)** : description du manifeste public alignée sur le stockage privé et la livraison protégée.
- **DOC-STATUS-1 (2026-12-26)** : création du tableau de bord et ajout de sa lecture obligatoire dans les consignes agents.
- **UI-SPECIALTY-PHOTO-RETIREMENT-1 (2026-12-26)** : décision de retrait des 20 photos raster historiques ; PR #744 à reconstruire après l'intégration de l'atlas SVG.
- **DEPLOY-WORKER-MANUAL-1 (2026-12-27)** : le workflow Worker exige désormais une confirmation manuelle explicite ; PR #763 à fusionner après validation des checks.

Détails et motifs : `docs/DECISIONS.md`.

## 3. PR ouvertes et preuves de validation

### PR #763 — déploiement Cloudflare manuel avec confirmation

- URL : https://github.com/TOKYO203/grok-medical-app/pull/763
- HEAD : `e4cb2dce8d91a5efa92c3de00d645c10f30d04e1`, base `1616aff`.
- Retire le déclencheur `push: main` de `Deploy Worker` ; conserve `workflow_dispatch` et exige `confirm_production=true`.
- Netlify Deploy Preview disponible ; CI/Security/E2E à vérifier sur le HEAD exact.
- Le déploiement déclenché automatiquement par la fusion #762 a terminé avec succès (run `52069513200`) : build Worker, injection des secrets, déploiement Wrangler et migrations DB terminés. Le site public n'a pas pu être vérifié par le navigateur de contrôle ; ne pas confondre réussite du workflow et smoke test applicatif.
- Fusionner #763 après contrôles verts pour empêcher les prochains déploiements automatiques.

### PR #732 — pilote « Douleur thoracique »

- URL : https://github.com/TOKYO203/grok-medical-app/pull/732
- HEAD historique : `2cd3554a3e83e28f1a93044ee5dcd3835281e51d`, base historique `21cceacd` ; branche à reconstruire depuis le main actuel.
- Préédition et audit source–affirmation réalisés ; références vérifiées : Fifth Universal Definition MI 2026, ACS 2025, aorte 2022, EP multisociétés AHA/ACC 2026, ESC/ERS 2019, ESC myocardite/péricardite 2025, NICE NG39, WSES 2019 et OMS TB.
- Les corrections portent notamment sur troponines, antithrombotiques, EP, pneumothorax compressif, imagerie et tuberculose.
- Aucune signature ni validation médicale n'est revendiquée. Conserver la PR en brouillon et ne pas publier le contenu avant la revue humaine finale.

### PR #744 — retrait des photographies raster historiques

- URL : https://github.com/TOKYO203/grok-medical-app/pull/744
- HEAD historique : `8497771e4c355f9e911a2f66a550ecb02766b7e5`, base historique `21cceacd` ; branche à reconstruire depuis le main actuel.
- Retire 20 photos raster inutilisées, le mapping `specialty-photo.ts` et son test ; ajoute un garde-fou empêchant leur réintroduction.
- La recherche de références ne trouve aucun appel applicatif à `specialtyPhotoFor`. L'atlas SVG duotone est déjà intégré par #756.
- Ne pas fusionner avant vérification du diff exact et du test de non-régression sur la branche reconstruite.

### PR #747 — dépendances npm

- URL : https://github.com/TOKYO203/grok-medical-app/pull/747
- HEAD : `3bf66007b20374bf5f2a53473ff5e4f1a63f3b81`, base historique `d395db1`.
- Regroupe 44 mises à jour mineures/patch ; Deploy Preview disponible.
- Branche en retard sur main : rebaser/reconstruire avant toute fusion, puis contrôler le lockfile, les tests, le build et les éventuelles migrations de versions majeures indirectes.

## 4. Travaux restant à faire — priorités

| Priorité | Sujet | État | Prochaine action |
|---|---|---|---|
| P0 | Politique de déploiement | PR #763 ouverte ; le run de déploiement automatique #762 a réussi | Fusionner #763 après CI/Security/E2E verts ; ne plus déployer sur simple push. |
| P1 | Pilote « Douleur thoracique » | Préédition et audit documentaire réalisés ; PR #732 sur base obsolète | Reconstruire la PR depuis main, revalider le diff et les tests ; laisser le contenu en attente de revue médicale signée. |
| P1 | Retrait des anciennes photos | Atlas SVG #756 intégré ; PR #744 sur base obsolète | Reconstruire #744, vérifier les suppressions, la licence et le test anti-régression. |
| P1 | Dépendances | PR #747 regroupe 44 mises à jour ; base obsolète | Rebaser, vérifier le lockfile, les tests et les changements de comportement avant fusion. |
| P1 | Revue clinique du corpus | 346 fiches toujours `pending-medical-review` (236 pathologies, 110 signes) | Dernière étape, après clôture des travaux internes ; utiliser le pack #710 et une validation signée. |
| P1 | Audit qualité produit | #746 fusionnée ; manifeste structurel 0 erreur/0 avertissement | Terminer le triage technique #636 ; ne jamais assimiler conformité structurelle et justesse clinique. |
| P2 | UX mobile et smoke tests | Couverture E2E renforcée dans #748/#762 | Vérifier visuellement les parcours réels, états vides/erreurs et cibles tactiles sur appareils. |
| P2 | Généralisation de l'atlas | #756 couvre les spécialités du manifeste | Étendre seulement après audit visuel et cohérence de la taxonomie. |

**Ordre obligatoire :** finir les contrôles internes et les correctifs restants ; vérifier les déploiements et la sécurité ; préparer un paquet de revue complet ; la revue humaine médicale intervient en toute dernière étape. Aucun statut de validation médicale ne doit être simulé ou déduit des tests.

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
