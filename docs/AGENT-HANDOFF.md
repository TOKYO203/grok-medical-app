# Agent handoff — Optimus

> **Source de vérité opérationnelle pour la reprise inter-agents.**
> Dernière mise à jour : 2026-12-19.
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

## 3. État courant — vérifié le 2026-12-19

### PR #696 — fusionnée

- Titre : `fix(ai): correct cache keys and provider budget accounting`
- Branche : `fix/ai-cache-budget-accounting`
- Commit de tête : `94da13cffc0933ee9f804e0683fb1ad22c067679`
- URL : https://github.com/TOKYO203/grok-medical-app/pull/696
- Statut vérifié : **fermée et fusionnée**.
- Portée : clé de cache IA tenant compte de la température normalisée ; consommation du budget global déplacée après rate-limit, validation et cache hit, avant génération fournisseur ; tests de régression adaptés.
- Checks rapportés au moment de la fusion : suite bloquante, E2E, CodeQL, audit dépendances, secret scan et build Cloudflare réussis.
- Ne pas en déduire que la production a été déployée : vérifier le workflow de déploiement du commit de merge séparément.

### PR #697 — ouverte, fusion non autorisée à ce stade

- Titre : `fix(security): align H3 license activation guards`
- Branche : `fix/license-activation-parity`
- Dernier SHA connu : `ccb10d19742e74a5e8becfb60fc8739e3ddd712a`
- URL : https://github.com/TOKYO203/grok-medical-app/pull/697
- Statut vérifié : **ouverte**, `mergeable=true`, non fusionnée.
- Portée : rate-limit avant lecture du corps, limite de taille 4 KiB, parsing JSON contrôlé, réponses fail-safe 503, no-store ; documentation de sécurité et tests de régression ajustés.
- Une assertion de test avait été corrigée pour attendre `jsonError(event, 429, ...)` plutôt que l'ancien appel direct à `setResponseStatus`.
- Le document de sécurité avait aussi été réparé après découverte de séquences littérales `\\n`.
- Dernier état de checks connu après le SHA ci-dessus : plusieurs checks encore en cours ou en attente (CodeQL, audit dépendances, suite bloquante, test et build). **Re-vérifier tous les checks sur le SHA actuel avant toute fusion.**

### PR #698 — ouverte, fusion bloquée par les règles GitHub

- Titre : `fix(ai): fail closed when global budget storage is unavailable`
- Branche : `fix/ai-budget-fail-closed`
- SHA connu : `38cc6c2209462ba47abe1bde94fc035ff5edc2ad`
- URL : https://github.com/TOKYO203/grok-medical-app/pull/698
- Statut vérifié : **ouverte**, `mergeable=true`, non fusionnée.
- Portée : le budget global IA échoue en mode fermé en production si le stockage Upstash est indisponible/non configuré ; distinction entre panne de stockage et quota épuisé ; tests associés.
- Les checks de code rapportés étaient réussis, mais GitHub a refusé la fusion en indiquant que **4 contrôles requis étaient attendus**.
- Ne pas désactiver ni contourner les règles. Diagnostiquer les contexts requis (check-runs/statuses, noms exacts, branche de base) ; sinon laisser la PR ouverte et documenter le blocage.

## 4. Audit de synchronisation — constat à confirmer par tests

Fichiers examinés :
- `src/components/optimus-sync-bridge.tsx`
- `src/lib/optimus-sync-model.ts`
- `src/lib/optimus-sync.ts`
- `src/lib/optimus-sync-model.test.ts`

Constat technique :
- Le modèle de fusion combine les progressions locales et distantes (XP, séries, statistiques par question, leçons, badges, cas et diagnostics) et utilise une révision optimiste côté serveur.
- Dans le chemin d'initialisation, si le push de l'état fusionné rencontre un conflit, le bridge fusionne le snapshot renvoyé et l'applique localement, mais ne semble pas tenter immédiatement un nouveau push.
- Risque potentiel : l'état fusionné peut rester local jusqu'à un changement ultérieur, sans réconciliation serveur immédiate.
- Le chemin normal de push semble déjà effectuer une nouvelle tentative après un conflit.
- Les tests présents couvrent surtout la logique pure de fusion ; aucun test d'intégration du conflit pendant l'initialisation n'a encore été identifié.

**À faire avant de modifier :** rechercher les tests du bridge et vérifier le cycle d'initialisation complet. Écrire un test reproductible du conflit d'initialisation. Si le défaut est confirmé, proposer une réconciliation bornée (nombre de tentatives limité, backoff/erreur explicite, pas de boucle infinie) dans une PR dédiée.

## 5. Prochaines actions — ordre recommandé

1. Recharger #697 et ses checks sur le SHA de tête courant. Corriger uniquement les échecs réels ; fusionner seulement si tous les contrôles requis sont verts.
2. Diagnostiquer les 4 contexts requis attendus de #698 sans contourner les protections.
3. Localiser les tests du bridge de synchronisation ; confirmer ou invalider le constat § 4 par un test.
4. Si correction de synchronisation nécessaire, créer une PR dédiée et limitée à la synchronisation de progression.
5. Vérifier les workflows de déploiement des commits fusionnés avant toute affirmation sur la production.
6. Ajouter une entrée au journal de décisions du dépôt pour chaque décision technique durable, et mettre à jour ce handoff.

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
