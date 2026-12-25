# Audit éditorial du pilote — Douleur thoracique

> Date : 2026-12-25  
> Périmètre : audit statique du JSON de la démarche et de son rendu dans `FicheView` / `/demarche/$id`.  
> Statut : prévalidation éditoriale en cours. **Aucune validation médicale humaine n'est revendiquée.**

## 1. Sources et limites de l'audit

Fichiers consultés :
- `private/content/demarches/douleur-thoracique.json`
- `src/components/demarche/fiche-view.tsx`
- `src/routes/demarche.$id.tsx`
- `src/components/demarche/plan-nav.tsx` (rendu du plan appelé depuis la route)
- `docs/STANDARD-FICHES-COMPLET.md`

L'audit vérifie la fonction pédagogique, les répétitions dans une même vue, la cohérence éditoriale, la traçabilité documentaire et les défauts formels évidents. Il ne remplace pas une revue clinique ligne par ligne avec confrontation aux recommandations.

## 2. Matrice section → fonction → contenu unique → répétitions → décision

| Zone | Fonction attendue | Information réellement apportée | Répétition / risque | Décision éditoriale |
|---|---|---|---|---|
| En-tête / objectif | Donner la compétence prioritaire | Écarter six causes létales avant de retenir une origine bénigne | Le bandeau d'introduction « six causes létales » répète presque mot pour mot cette liste | Garder l'objectif unique ; supprimer le bandeau redondant après ajout d'un test ciblé |
| Drapeaux rouges racine | Triage immédiat par signes et conduite | Cinq présentations cliniques avec action associée ; certaines regroupent deux diagnostics (EP / pneumothorax) | Recoupe les six diagnostics de l'objectif, mais apporte des signes et actions non présents dans l'objectif | Garder : fonction clinique distincte, ne pas supprimer |
| Introduction — définition | Délimiter le symptôme | Douleur perçue entre base du cou et diaphragme ; origine thoracique ou extra-thoracique | Pas de répétition exacte dans les autres sections | Garder, condenser si nécessaire |
| Introduction — enjeu / liste fréquence-risque-bénéfice | Justifier l'intérêt de la démarche | Motif fréquent, risque de retard, éviter banalisation et examens excessifs | La liste « risque » répète plusieurs causes déjà citées dans l'objectif ; le bénéfice recoupe la logique générale de la démarche | Fusionner en un paragraphe bref ; éviter la liste qui répète les diagnostics |
| Introduction — annonce du plan | Orienter la lecture | Confirmer, évaluer gravité, chercher, synthétiser, traiter | Le plan est déjà affiché par `PlanStrip` sur mobile/tablette et `PlanRail` sur grand écran ; la phrase redit les sept étapes | Retirer l'énumération du plan ; conserver uniquement le principe non redondant « la gravité passe avant l'étiologie » |
| Introduction — piège d'entrée | Prévenir une erreur d'ancrage | Douleur reproductible ≠ exclusion formelle d'un SCA | Rappelé dans la table des faux positifs et la flashcard fc-09 | Répétition pédagogique acceptable : callout de vigilance + explication détaillée + carte de rappel ont des formats différents. Vérifier toutefois qu'il n'y a pas trois répétitions dans une même vue |
| Confirmer le symptôme | Organiser interrogatoire et examen | Caractérisation, T.O.R.A.C., examen physique, pièges diagnostiques | La mnémotechnique TORAC reprend les items de la liste ; la flashcard ne porte pas de question TORAC dédiée | Garder la mnémotechnique comme outil de rappel, mais s'assurer que les cinq lettres correspondent exactement à la liste. Pas de suppression automatique |
| Évaluer la gravité | Identifier instabilité et terrain à risque | Signes d'urgence, conduite immédiate, tableau par système, distinction terrain/gravité | Recoupe certains signes avec les drapeaux rouges, mais ajoute ABCDE, monitorage et critères de retentissement | Garder ; contrôler la cohérence clinique des conduites dans la revue médicale |
| Démarche étiologique | Choisir les examens selon hypothèses | Tableau des causes graves + tableau des examens et rôle | Les six urgences recoupent l'objectif et la synthèse ; le deuxième tableau ajoute la stratégie d'examens | Garder les deux tableaux si leur rôle est explicite ; supprimer les phrases introductives qui paraphrasent les titres |
| Synthèse étiologique | Classer les causes par mécanisme | Groupes cardio-vasculaire, pleuro-pulmonaire, digestif, pariétal, fonctionnel ; causes bénignes/curables | Répète les diagnostics de la démarche étiologique, mais sous une taxonomie différente et avec des arguments de classement | Garder si cette section sert de tableau récapitulatif d'examen ; vérifier les doublons terminologiques et les diagnostics mal classés |
| Conduite à tenir | Décider, traiter, surveiller, orienter | Mesures générales, situations vitales, adaptation aux ressources, transfert | Reprend les six urgences déjà citées, mais apporte des actions thérapeutiques et l'orientation | Garder : rôle distinct ; revue médicale obligatoire des traitements et contre-indications |
| Conclusion | Consolider le raisonnement | Résumé, hantise, prévention, trois questions finales | Reformule le fil de la fiche et la priorité du risque | Garder une synthèse courte ; éviter de réénumérer toutes les causes |
| Mnémotechniques | Faciliter le rappel actif | DANGER, T.O.R.A.C., 3E, A.I.R. | DANGER reprend les six causes létales ; TORAC/3E/AIR reprennent des points du corps | Répétition intentionnelle acceptable dans un bloc de révision distinct ; contrôler exactitude et non-ambiguïté des acronymes |
| Flashcards | Tester la récupération active | 12 cartes sur les urgences, examens, pièges et contexte malgache | Recoupent plusieurs paragraphes, callouts et mnémotechniques | Répétition intentionnelle acceptable si chaque carte teste une seule notion. Revoir les cartes fc-02, fc-05, fc-07, fc-10, fc-11 sur le plan clinique |
| Mindmap | Vue synthétique alternative | Définition, urgences, gravité, causes par appareil, réflexes d'examen | Recouvre le corps et les mnémotechniques, mais est affichée dans un onglet séparé | Garder comme représentation alternative ; ne pas compter comme doublon dans le flux de lecture |
| Sources | Permettre la vérification | Six références : AHA/ACC 2021, ACC/AHA/ACEP 2025, ESC 2023 ACS, ACC/AHA 2022 aorte, ESC 2019 EP, BTS 2023 pleural | Les sources sont seulement à la racine, sans rattachement visible par section dans le JSON de ce pilote | P1 documentaire : rattacher les affirmations/sections aux sources exactes selon le schéma de démarche, vérifier liens directs, dates et actualité. Ne pas inventer de références |

## 3. Défauts éditoriaux suffisamment établis

### E1 — Bandeau d'introduction redondant avec l'objectif

Le bloc d'introduction intitulé « À éliminer d'emblée — les six causes létales » énumère les mêmes six diagnostics que le champ `objective`, déjà affiché au-dessus des drapeaux rouges. Le bloc ne donne ni signe discriminant ni conduite supplémentaire. Il est donc redondant dans la même vue.

**Action proposée :** retirer ce seul callout. Ne pas supprimer `redFlags[]`, qui contient des présentations cliniques et des actions.

### E2 — Annonce du plan redondante avec la navigation

Le paragraphe d'introduction réénumère les étapes de la démarche. Or la route rend déjà `PlanStrip` (mobile/tablette) et `PlanRail` (grand écran) à partir des mêmes sections.

**Action proposée :** remplacer l'énumération par la seule idée non redondante : « La gravité passe avant l'étiologie quand la vie est en jeu. » Cette modification ne change pas la conduite médicale.

### E3 — Introduction trop chargée

L'introduction comporte définition, enjeu, liste fréquence/risque/bénéfice, callout des six causes, annonce du plan et piège d'entrée. Cela fait plusieurs rappels de la priorité des urgences avant même la section dédiée à la gravité.

**Action proposée :** après E1/E2, réévaluer la nécessité de la liste fréquence/risque/bénéfice. Préserver la définition et le piège d'entrée, qui ont une fonction identifiable.

## 4. Contrôles documentaires et points à faire vérifier médicalement

### P1 — Références à consolider

- La référence ACC/AHA/ACEP 2025 est reliée à une page générique de revue (`https://www.ahajournals.org/journal/circ`), pas à la publication du guide. Remplacer par le lien DOI/publication exact après vérification.
- La source ESC 2019 sur l'embolie pulmonaire doit être confrontée à la stratégie diagnostique actuellement en vigueur ; ne pas la remplacer sans confirmer la recommandation la plus récente.
- Les sources ne sont pas associées aux sections dans ce fichier, alors que la traçabilité par section est une exigence du standard général. Vérifier le schéma propre aux démarches avant toute migration.
- Les dates `verifiedAt: 2026-10-16` doivent être confirmées par une vraie vérification de chaque source ; la date ne prouve pas à elle seule que le contenu de la fiche est couvert.

### À soumettre au médecin — ne pas corriger automatiquement

Les points suivants sont des questions de revue clinique, pas des erreurs médicales déclarées :
- Terminologie et stratégie de l'EP : « à haut risque », probabilité clinique, D-dimères et place de l'angio-TDM.
- Séquence des antiagrégants/anticoagulants dans le SCA lorsqu'une dissection aortique est suspectée ; les formulations générales peuvent être trop absolues selon le contexte.
- Indications de thrombolyse/reperfusion de l'EP à haut risque et contre-indications.
- Décompression du pneumothorax compressif : terminologie du geste, site/technique et conduite selon le contexte local.
- Tamponnade : stabilisation, geste et environnement expert.
- Rupture œsophagienne : bilan, antibiothérapie et orientation spécialisée.
- Place des gaz du sang, de la radiographie thoracique et de la biologie systématique dans le bilan initial, à individualiser selon stabilité et hypothèse.
- Contexte Madagascar : conserver la tuberculose dans le différentiel, mais vérifier les formulations et les ressources locales avec une source nationale récente.

## 5. Contrôles formels observés

- 7 sections structurées : introduction, symptôme, gravité, étiologie, synthèse, conduite, conclusion.
- 4 mnémotechniques.
- 12 flashcards (seuil minimal de 10 atteint).
- Mindmap présente.
- 6 références racine, toutes avec URL HTTPS et `verifiedAt`.
- Le fichier de démarche consulté n'expose pas de `reviewStatus` dans son en-tête ; ne pas déduire de ce seul constat qu'une validation médicale a eu lieu. Vérifier le contrat de statut propre aux démarches.
- La fiche possède un champ `objective` affiché une fois après le correctif proposé dans PR #703 ; cette PR n'est pas fusionnée à la date de l'audit.

## 6. Décision de prévalidation

**Prévalidation éditoriale : non terminée.** E1 et E2 sont des corrections à faible risque, clairement justifiées par le rendu. E3 et la consolidation des sources nécessitent un passage supplémentaire avant fermeture du pilote.

**Validation médicale : en attente.** Aucun statut ne doit être changé sans revue humaine attribuable et traçable.

## 7. Prochaine séquence

1. Faire E1 et E2 dans une PR dédiée, avec test de non-régression du contenu d'introduction et du rendu du plan.
2. Exécuter les tests ciblés et les workflows CI ; ne pas affirmer de résultat avant lecture des checks.
3. Corriger la traçabilité des sources uniquement après vérification du schéma et des références officielles exactes.
4. Faire relire la fiche par un médecin sur les points listés au §4.
5. N'étendre le standard à d'autres fiches qu'après revue indépendante de ce pilote.


## 8. Addendum — vérification des références bibliographiques (2026-12-25)

Les six liens ont été revérifiés sur les pages des éditeurs/sociétés savantes et la date `verifiedAt` du JSON a été actualisée au 2026-12-25. Cette date atteste une vérification bibliographique du lien et des métadonnées, pas une revue de toutes les recommandations cliniques de la fiche.

| Référence | Lien direct corrigé | Vérification |
|---|---|---|
| AHA/ACC Chest Pain 2021 | DOI `10.1161/CIR.0000000000001029` | Publication et DOI confirmés ; la page signale plusieurs corrections/errata, à intégrer lors de la revue médicale. |
| ACC/AHA/ACEP/NAEMSP/SCAI ACS 2025 | DOI `10.1161/CIR.0000000000001309` | Remplace le lien générique vers la page d'accueil de Circulation. Publication parue le 27 février 2025, version imprimée dans Circulation 151 (2025), e771–e862. |
| ESC ACS 2023 | DOI `10.1093/eurheartj/ehad191` | Publication confirmée, Eur Heart J 2023;44(38):3720–3826 ; erratum publié en 2024 à prendre en compte. |
| ACC/AHA Aortic Disease 2022 | DOI `10.1161/CIR.0000000000001106` | DOI officiel confirmé. |
| ESC/ERS PE 2019 | DOI `10.1093/eurheartj/ehz405` | Publication confirmée dans Eur Heart J 2020;41(4):543–603. Le millésime 2019 correspond au nom de la recommandation ; la publication finale du journal est datée 2020. Aucune recommandation ESC plus récente n'a été identifiée dans les sources officielles consultées ; ne pas en déduire une preuve absolue d'absence de mise à jour. |
| BTS Pleural Disease 2023 | Page officielle « Pleural Disease Full Guideline » | Page complète de la recommandation confirmée, publication 1 juillet 2023, Thorax 2023;78:s1–s42. |

### Conséquences pour la revue
- Les liens génériques ont été remplacés par des DOI/publications directes dans le JSON de la branche de PR #704.
- Les recommandations 2021, 2019/2020 et 2022 sont anciennes par rapport à la date de la fiche : elles ne doivent pas être présentées comme des recommandations récentes. Les documents 2025 ACS et 2023 ESC/BTS sont plus récents mais ne couvrent pas toutes les affirmations de la fiche.
- La vérification d'un DOI ne prouve pas qu'une affirmation particulière est correctement soutenue par cette source. Un mapping affirmation → section → source → recommandation/page reste nécessaire.
- Les éventuels errata 2021 AHA/ACC et 2024 ESC ACS doivent être lus avant clôture de la revue médicale.
