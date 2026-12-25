# GitHub Actions et coûts d'exécution — consignes aux agents Optimus

> Dernière vérification : 2026-12-25.
> Source : export détaillé de facturation GitHub fourni par le propriétaire du dépôt, période du 01/12/2026 au 25/12/2026.
> Ce relevé est un instantané historique ; vérifier la page Billing avant toute décision financière.

## 1. Conclusion à retenir

L'export détaille une consommation brute proche de 29,88 USD, mais **chaque ligne présente un montant net de 0 USD** grâce à une remise / couverture incluse égale au montant brut. Le tableau Billing partagé séparément affichait 29,86 USD de consommation brute et 29,86 USD d'utilisation incluse. Il existe donc un écart d'environ 0,02 USD entre le total recalculé de l'export et la vue synthétique ; ne pas le masquer ni prétendre que les deux exports sont parfaitement identiques.

**Ne pas interpréter 29,86 USD comme une facture à payer.** Sur les lignes transmises, le net est nul. Cela ne garantit pas que les futurs dépassements resteront couverts.

## 2. Répartition recalculée depuis les 161 lignes de l'export

| SKU | Montant brut recalculé | Montant net recalculé | Interprétation |
|---|---:|---:|---|
| `actions_linux` | 29,742000 USD | 0 USD | Minutes de runners Linux |
| `actions_storage` | 0,004659 USD | 0 USD | Stockage Actions (GB-heures) |
| `sandbox_linux` | 0,098846 USD | 0 USD | Temps de calcul Sandbox |
| `sandbox_memory` | 0,034533 USD | 0 USD | Mémoire Sandbox |
| **Total export** | **29,880038 USD** | **0 USD** | Couverture intégrale sur les lignes exportées |

Les valeurs sont recalculées en additionnant les colonnes `gross_amount` et `net_amount` des 161 lignes. Elles ne doivent pas être présentées comme un relevé bancaire ou une facture émise.

## 3. Où part la consommation Actions ?

Les minutes `actions_linux` sont attribuées principalement à ces workflows du dépôt `grok-medical-app` :

- `.github/workflows/security.yml` — contrôles de sécurité ;
- `.github/workflows/e2e.yml` — tests end-to-end ;
- `.github/workflows/ci.yml` — intégration continue ;
- `.github/workflows/deploy-worker.yml` — déploiement Worker ;
- `.github/workflows/db-recovery.yml` — test de récupération ;
- `.github/workflows/backup-supabase.yml` — sauvegarde associée au dépôt `university`, distincte de `grok-medical-app`.

Le relevé contient également des exécutions déclenchées par `dependabot[bot]`. Les agents doivent distinguer les consommations du dépôt Optimus de celles d'autres dépôts ou services du compte.

Le tarif unitaire observé dans l'export pour `actions_linux` est de **0,006 USD/minute**. À titre de conversion arithmétique : 100 minutes = 0,60 USD brut, avant remise ou quota.

## 4. Règles d'optimisation pour tous les agents IA

1. **Ne pas lancer de workflows pour rien.** Regrouper les modifications cohérentes et éviter les commits successifs qui déclenchent plusieurs fois CI, Security et E2E.
2. **Choisir les contrôles proportionnés au changement.** Pour une modification documentaire sans code, privilégier les contrôles documentaires disponibles ; ne pas déclencher volontairement plusieurs suites E2E lourdes si les règles du dépôt ne l'exigent pas.
3. **Ne jamais désactiver les protections requises.** Ne pas supprimer CI, sécurité, tests de régression ou E2E nécessaires pour économiser quelques centimes.
4. **Éviter les déclencheurs redondants.** Avant de modifier un workflow, examiner `on:`, les filtres `paths`, les événements PR/push, les schedules et les éventuels déclenchements en cascade. Proposer un changement ciblé et tester ses effets.
5. **Ne pas relancer automatiquement un workflow déjà réussi** sans raison technique, changement de SHA ou demande explicite.
6. **Conserver des artefacts raisonnables.** Vérifier durée de rétention et taille ; ne pas conserver indéfiniment les rapports volumineux.
7. **Identifier le bon propriétaire de la dépense.** Vérifier `repository`, `workflow_path`, `username` et `sku` dans l'export avant d'attribuer une consommation à Optimus.
8. **Contrôler le net, pas seulement le brut.** Lire `gross_amount`, `discount_amount` et `net_amount`, ainsi que les limites de budgets/quota. Une couverture actuelle n'est pas une garantie future.
9. **Ne pas confondre Actions et Sandbox.** Les lignes `sandbox_linux` et `sandbox_memory` sont des SKU séparés ; les minutes de workflow ne les expliquent pas.
10. **Signaler les coûts avant les opérations inhabituelles.** Si une tâche peut générer un volume inhabituel (boucles E2E, matrices massives, builds répétés, gros artefacts, sandbox prolongée), l'agent doit estimer l'impact, limiter l'exécution et demander confirmation si le coût potentiel n'est pas négligeable.

## 5. À ne pas faire

- Ne pas conclure qu'une CI rouge en quelques secondes signifie automatiquement que les minutes Actions sont épuisées. Examiner le message d'erreur du job et la page Billing ; les échecs peuvent avoir d'autres causes.
- Ne pas conclure que les workflows sont gratuits dans toutes les circonstances parce que le net de cet export est nul.
- Ne pas désactiver les tests de sécurité ou de non-régression pour réduire la consommation.
- Ne pas toucher aux flux de paiement ou de licence commerciale : ils restent hors périmètre du chantier Optimus.
- Ne pas lancer de workflows manuellement en boucle pour « vérifier » un résultat déjà disponible.

## 6. Procédure de contrôle avant et après une tâche coûteuse

Avant :
- examiner les workflows susceptibles d'être déclenchés ;
- vérifier si le changement touche réellement le code testé ;
- limiter les commits intermédiaires et les relances ;
- vérifier le budget, les quotas et les alertes du compte si l'action est susceptible de dépasser l'usage inclus.

Après :
- consulter les conclusions des workflows sur le SHA exact ;
- éviter les reruns sans diagnostic ;
- en cas d'évolution inhabituelle, examiner l'export de consommation par SKU, dépôt, workflow et utilisateur ;
- consigner le résultat dans le journal inter-agents sans exposer de secret ni de donnée de facturation personnelle inutile.

## 7. Limites de l'analyse

- L'export transmis couvre les lignes visibles du 1er au 25 décembre 2026, et la synthèse Billing affichée séparément porte sur la période mensuelle complète. Les deux totaux diffèrent d'environ 0,02 USD.
- Le montant net nul est établi pour les lignes de cet export, pas pour toute utilisation future ni pour d'autres services non présents dans ce fichier.
- Ce document ne modifie aucun workflow et ne change aucun paramètre de facturation.
