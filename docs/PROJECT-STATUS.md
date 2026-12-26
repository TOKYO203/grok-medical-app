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
| #710 | Pack de revue clinique | Fusionnée. Prépare l'organisation de la revue humaine ; ne vaut pas validation médicale des fiches. |
| #718 | Sélection du cas suivant selon la spécialité canonique | Fusionnée. Aligne le parcours de détail sur le résolveur de spécialité utilisé par la liste. |
| #720 | Couverture chirurgie viscérale et crédits d'illustrations | Fusionnée. |

### Correctifs et décisions consignés dans le dépôt

- **BUG-1 (2026-12-16)** : sécurisation du rendu des démarches lorsque les étapes premium ne sont pas encore chargées ; état de récupération en cas d'échec. Voir `docs/DECISIONS.md`.
- **BUG-2 (2026-12-16)** : normalisation du type `verificationNotes` dans 122 fiches de nosographie ; le journal rapporte la vérification du rendu des 366 pages correspondantes.
- **CAT-1 (2026-12-26)** : harmonisation des spécialités de 16 decks (neurologie et urgences), avec test de non-régression.
- **UX-IMG-2 (2026-12-26)** : correction de la traçabilité des licences et des attributions du livre Signes.
- **UX-CASE-1 (2026-12-26)** : sélection du cas suivant à partir de la spécialité canonique.
- **SEC-CONTENT-1 (2026-12-26)** : description du manifeste de nosographie alignée sur le stockage privé et la route de livraison protégée.

Les détails et motifs sont conservés dans `docs/DECISIONS.md`. Les mentions de tests dans ce journal décrivent les preuves consignées par les lots concernés ; elles ne signifient pas que tous ces contrôles ont été rejoués sur le HEAD actuel de `main`.

## 3. PR en cours et preuves de validation

### PR #722 — manifeste de nosographie et livraison protégée

- URL : https://github.com/TOKYO203/grok-medical-app/pull/722
- Branche : `fix/pathology-manifest-security-description-sync-main-20261226`
- HEAD vérifié avant l'ajout du présent document : `a20c2e1812e9318481386cac82b10e065e53963c`
- Base observée : `main` à `724adf16b6c9faa8fb8e951991e2caef1171f584`
- État observé : PR ouverte, non fusionnée, `mergeable=true`.
- Périmètre du correctif : métadonnées du manifeste, test de non-régression et journal de décision. Aucun changement de route runtime, de contrôle d'accès, de contenu médical ou de paiement.

**Contrôles réussis sur le HEAD `a20c2e1` (2026-12-26) :**

| Contrôle | Résultat observé |
|---|---|
| CI — run 51931045729 | Réussi |
| E2E — run 51931045808 | Réussi |
| Security — run 51931045761 | Réussi |
| Netlify Deploy Preview | Réussi : https://deploy-preview-722--cheerful-otter-56f2b3.netlify.app |

Ces résultats concernent précisément le SHA indiqué. L'ajout de ce document créera un nouveau commit et nécessitera donc une nouvelle exécution des workflows sur le nouveau HEAD.

**Décision de livraison :** ne pas considérer la PR comme fusionnée ou médicalement approuvée. Vérifier les nouveaux checks après mise à jour, puis obtenir la revue/autorisation humaine requise.

### PR #713 — doublon remplacé

- Fermée comme doublon de #722.
- Non fusionnée.
- La branche de #722 a été recréée depuis `main` afin d'éviter un force-push ou une réécriture de branche partagée.

## 4. Travaux restant à faire — ordre de priorité

| Priorité | Sujet | État | Prochaine action attendue |
|---|---|---|---|
| P0 | Stabiliser #722 | En cours | Attendre les checks sur le HEAD incluant ce document ; vérifier diff, statut et revue humaine. |
| P0 | Sécurisation QCM Premium — #717 | À reconstruire | Repartir de `main`, conserver le diff pertinent et ajouter des tests d'intégration de la route HTTP réelle : aucune réponse attendue, explication ou métadonnée sensible ne doit fuiter côté client ; préserver notation et rendu. |
| P0 | Garde d'accès Premium — #719 | À reconstruire | Repartir de `main` ; tester la route réelle : accès direct hors UI, jeton absent/invalide/expiré, secret/config absent, réponses d'erreur et politique de cache. |
| P1 | Revue clinique du corpus | À organiser | Utiliser le pack #710 ; planifier une revue humaine traçable des 346 fiches en attente. |
| P1 | Pilote « Douleur thoracique » | En cours / à consolider | Finaliser la qualité éditoriale, les objectifs, la structure, les sources et les pièges pédagogiques avant revue médicale. |
| P1 | Audit qualité pédagogique/UX — #702 | À exploiter | Transformer les constats d'audit en tâches suivies, vérifier les corrections et mesurer les régressions. |
| P1 | Traçabilité inter-agents — #699 | À auditer | Examiner le diff actuel par rapport à `main` avant toute décision ; ne pas supposer que l'ancien état est encore valable. |
| P1 | Contrôle des sources — #705 | À auditer | Vérifier le contrôle sur les fiches réelles et les sources citées, pas uniquement sur des cas synthétiques. |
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
