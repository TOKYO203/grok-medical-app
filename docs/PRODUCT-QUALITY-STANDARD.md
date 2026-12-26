# Standard de qualité éditoriale et pédagogique — Optimus

> Statut : standard de travail proposé, à appliquer progressivement après vérification de compatibilité avec les schémas existants.
> Date : 2026-12-25.
> Portée : contenu pédagogique médical avant revue humaine. Ce document ne remplace ni les recommandations médicales officielles ni la validation par un médecin.

## 1. Principe directeur

Une fiche transmise à un médecin correcteur doit être déjà aboutie sur le plan éditorial et pédagogique. Le médecin doit pouvoir consacrer l'essentiel de son temps à la justesse clinique, aux nuances, aux sources et aux adaptations locales — pas à réorganiser, raccourcir ou réécrire le document.

La revue humaine médicale reste obligatoire. Une validation automatique, une relecture par IA ou un statut technique « PASS » ne constitue jamais une validation clinique.

## 2. Les quatre prévalidations obligatoires

### A. Structure
- Une architecture stable, adaptée au type de ressource.
- Une fonction distincte pour chaque rubrique.
- Aucun objectif pédagogique dupliqué dans plusieurs sections.
- Aucun doublon inter-rubriques sans justification didactique.
- Titres hiérarchisés et intitulés explicites.
- Pas de rubrique vide, décorative ou sans valeur ajoutée.

### B. Pédagogie
- Objectifs observables, utiles et formulés une seule fois.
- Progression logique : du problème clinique vers le raisonnement, puis vers la synthèse.
- Chaque paragraphe, tableau, algorithme ou encadré doit apporter une information ou un entraînement distinct.
- Les éléments essentiels sont hiérarchisés ; les détails secondaires ne masquent pas les messages prioritaires.
- Les tableaux et algorithmes sont utilisés lorsqu'ils améliorent réellement la comparaison ou la décision, pas comme décoration.

### C. Rédaction
- Français médical correct, précis et homogène.
- Phrases concises ; suppression des répétitions, remplissages et formulations vagues.
- Abréviations définies à leur première occurrence, sauf abréviations universelles selon le contexte.
- Terminologie stable dans toute la fiche.
- Unités, notations, titres, listes et tableaux cohérents.
- Aucune affirmation formulée avec une certitude supérieure à celle permise par sa source.

### D. Cohérence et traçabilité médicale préliminaires
- Sources identifiables, accessibles et pertinentes pour les affirmations importantes.
- Date de vérification des sources renseignée selon le schéma du dépôt.
- Absence de contradiction interne non résolue.
- Incertitudes, controverses, données manquantes et différences de recommandations explicitement signalées.
- Distinction claire entre recommandations internationales et adaptations locales.
- Aucune posologie, valeur seuil ou conduite thérapeutique ajoutée sans source appropriée et conformité au cahier des charges du dépôt.

## 3. Défauts bloquants avant revue humaine

Une fiche ne peut pas être soumise si l'un des défauts suivants persiste :
- objectifs pédagogiques répétés ;
- redondance manifeste entre sections ;
- section sans fonction identifiable ;
- contradiction interne ;
- affirmation clinique importante sans source traçable ;
- formulation ambiguë pouvant changer le sens clinique ;
- erreur de langue ou de terminologie qui gêne la compréhension ;
- structure non conforme au schéma ou au standard applicable ;
- contenu local présenté à tort comme universel ;
- statut de revue médicale trompeur.

Les répétitions utiles à la mémorisation sont autorisées uniquement si leur fonction est explicite (rappel, synthèse, alerte, entraînement) et si elles ne reproduisent pas inutilement un bloc entier.

## 4. Contrôle qualité à réaliser sur chaque lot

1. **Inventaire :** lister les fiches, leur type, leur schéma et leur statut de revue.
2. **Contrôle structurel :** valider les champs requis, l'ordre des sections et les rubriques adaptées au type de fiche.
3. **Détection des répétitions :** comparer les objectifs, titres, paragraphes et messages entre rubriques ; une détection automatique est un signal à examiner, pas une preuve suffisante.
4. **Relecture pédagogique :** vérifier la progression et la valeur ajoutée de chaque section.
5. **Relecture linguistique :** corriger grammaire, syntaxe, terminologie et concision.
6. **Traçabilité des sources :** vérifier la présence, la qualité, la date et la correspondance des sources.
7. **Cohérence médicale préliminaire :** relever contradictions et affirmations douteuses sans inventer de résolution.
8. **Contrôle automatisé :** exécuter les validateurs et tests adaptés au type de contenu.
9. **Relecture indépendante :** refaire une lecture complète en se plaçant du point de vue d'un étudiant et d'un médecin correcteur.
10. **Décision de soumission :** soumettre seulement si aucun défaut éditorial bloquant connu ne subsiste ; conserver le statut médical en attente jusqu'à signature humaine.

## 5. Grille de sortie

| Dimension | Acceptation | Refus / reprise |
|---|---|---|
| Structure | Rubriques utiles, distinctes et ordonnées | Doublons, objectifs répétés, sections inutiles |
| Pédagogie | Progression claire, objectifs observables | Accumulation d'informations sans raisonnement |
| Rédaction | Précise, concise, homogène | Ambiguïtés, fautes gênantes, remplissage |
| Sources | Traçables et pertinentes | Sources absentes, vagues ou non reliées aux affirmations |
| Cohérence | Pas de contradiction non signalée | Contradiction ou certitude injustifiée |
| Technique | Schéma et tests conformes | JSON invalide, champs incohérents, tests rouges |
| Gouvernance | Statut de revue honnête | Toute prétention à une validation humaine non réalisée |

## 6. Règle de statut

- Avant signature médicale : conserver `pending-medical-review` (ou le statut équivalent défini par le schéma réel).
- Ne jamais transformer un statut par script, IA ou simple passage de tests en statut de validation humaine.
- Toute validation humaine doit être attribuable et traçable conformément au registre du dépôt.

## 7. Pilote : fiches d'orientation diagnostique

Le premier chantier applique ce standard aux fiches d'orientation diagnostique.

Ordre :
1. Inspecter le schéma réel, les exemples et les tests existants.
2. Cartographier les rubriques et leurs fonctions pédagogiques.
3. Identifier les répétitions (notamment objectifs, introduction, synthèse et messages clés).
4. Proposer une architecture cible minimale, sans supprimer une information cliniquement utile.
5. Tester cette architecture sur un petit lot représentatif.
6. Comparer avant/après : lisibilité, longueur, redondance, couverture des objectifs, traçabilité des sources et conformité technique.
7. Faire valider le modèle éditorial avant de l'appliquer au corpus entier.

## 8. Ce que ce standard ne permet pas

- Il n'autorise pas une réécriture massive sans audit du schéma.
- Il n'autorise pas à supprimer une répétition qui sert une fonction pédagogique ou de sécurité sans analyse.
- Il ne permet pas de substituer des connaissances générales à une source exigée.
- Il ne permet pas de déclarer une fiche « médicalement validée ».
- Il ne change pas les règles du dépôt concernant les posologies, les sources, les adaptations locales, la confidentialité ou les branches protégées.
