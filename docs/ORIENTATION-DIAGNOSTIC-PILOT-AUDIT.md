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


## 9. Grille de revue médicale — à remplir par un médecin

> Cette grille est un support de relecture. Les questions ci-dessous ne sont pas des conclusions d'erreur et ne doivent pas être converties en changements de contenu sans décision du médecin relecteur.

| Domaine | Affirmation / zone à relire | Question de validation clinique | Décision du relecteur |
|---|---|---|---|
| Triage | Liste des six diagnostics immédiatement menaçants | La liste couvre-t-elle les urgences à ne pas manquer dans le périmètre adulte non traumatique ? Faut-il expliciter une limite de périmètre ? | À remplir |
| SCA | ECG « idéalement moins de 10 minutes » et répétition si douleur persistante | Formulation conforme aux recommandations retenues et au contexte d'accès à l'ECG ? Que faire si ECG initial non diagnostique ? | À remplir |
| SCA | Troponines ultrasensibles sériées | Le texte précise-t-il suffisamment l'utilisation d'un algorithme validé (0/1 h, 0/2 h selon disponibilité/assay), les délais et les limites d'une valeur isolée ? | À remplir |
| SCA / dissection | « Pas d'anticoagulant empirique » devant suspicion de syndrome aortique | La formulation est-elle sûre et suffisamment contextualisée ? Quels éléments cliniques imposent de rechercher une dissection avant antithrombotiques ? | À remplir |
| EP | Probabilité clinique puis D-dimères si probabilité faible/intermédiaire | Le parcours est-il cohérent avec le score choisi (Wells/Genève/gestalt), l'âge, la grossesse et les limites des D-dimères ? Le cas de probabilité élevée est-il explicitement exclu de la stratégie D-dimères ? | À remplir |
| EP | Angio-TDM et patient instable | L'algorithme décrit-il correctement la place de l'échographie au lit et la décision de reperfusion si transfert au scanner impossible ? | À remplir |
| EP | « EP à haut risque » et « EP massive » | La terminologie est-elle homogène et alignée sur la définition hémodynamique ? Éviter les catégories fondées uniquement sur la taille du thrombus. | À remplir |
| Syndrome aortique | Asymétrie des pouls/PA et angio-TDM | Les signes sont-ils présentés comme évocateurs mais non obligatoires ? La stratégie chez l'instable est-elle correctement différenciée ? | À remplir |
| Pneumothorax compressif | Tableau mentionnant radiographie thoracique et décompression clinique | Le texte exclut-il sans ambiguïté toute attente d'imagerie en cas de suspicion clinique avec instabilité ? Vérifier cohérence entre tableau, drapeaux rouges et callout. | À remplir |
| Tamponnade | Signes classiques et échographie au lit | Le texte évite-t-il de présenter la triade de Beck comme constamment présente ? Les indications et le lieu du drainage sont-ils exacts ? | À remplir |
| Rupture œsophagienne | Scanner, jeûne, antibiothérapie, chirurgie urgente | Les éléments diagnostiques et le parcours de transfert sont-ils adaptés aux ressources disponibles ? | À remplir |
| Oxygène | Oxygène uniquement si hypoxémie ou détresse respiratoire | Les seuils et cibles de saturation sont-ils suffisamment explicités ou faut-il renvoyer au protocole local ? | À remplir |
| Biologie | NFS, glycémie, ionogramme, créatinine, hémostase, groupage-RAI | Le caractère « orienté selon hypothèse et gravité » est-il assez clair pour éviter un bilan systématique non justifié ? | À remplir |
| Examens | Gaz du sang et radiographie thoracique | Leur rôle est-il individualisé et ne risque-t-il pas de retarder un traitement vital ? | À remplir |
| Madagascar | Tuberculose, accès à l'imagerie, transfert, disponibilité des traitements | Les propositions sont-elles réalistes selon les niveaux de soins et les ressources nationales ? Ajouter une référence nationale si disponible. | À remplir |

### Traçabilité obligatoire de la validation humaine

- Nom / fonction du médecin relecteur : à renseigner.
- Date de revue : à renseigner.
- Version ou SHA du contenu relu : à renseigner.
- Références effectivement consultées : à renseigner.
- Décisions par point : accepté / corrigé / rejeté / à discuter.
- Modifications demandées et leur emplacement : à renseigner.
- Statut final : ne peut être modifié qu'après signature/validation explicite du médecin habilité selon le processus du projet.


## 10. Addendum — audit éditorial des mnémotechniques et flashcards

> Audit statique du contenu au 2026-12-25. Les constats ci-dessous portent sur la lisibilité et la fonction pédagogique ; ils ne constituent pas une validation ni une correction clinique.

### Mnémotechniques

| Élément | Constat éditorial | Décision |
|---|---|---|
| T.O.R.A.C. | Les cinq lettres correspondent chacune à une dimension identifiable de l'interrogatoire. | Conserver ; vérifier seulement l'alignement avec la liste détaillée de l'interrogatoire. |
| DANGER | L'entrée « N — No air » introduit une expression anglaise dans un développement autrement francophone ; l'association lettre/terme est moins immédiate. | À reformuler avec le médecin ou le responsable pédagogique ; ne pas inventer une expansion clinique pour sauver l'acronyme. |
| 3 E | « Enzymes — troponines sériées » appelle une harmonisation terminologique et une vérification clinique ; le terme peut être daté ou imprécis selon le contexte pédagogique. | Soumettre au médecin ; aucune correction automatique. |
| A.I.R. | « Respiration diminuée d'un côté » est moins spécifique dans sa formulation que les deux autres entrées et ne précise pas le signe sémiologique attendu. | Clarifier avec le médecin ; ne pas modifier le signe sans validation clinique. |

### Flashcards — granularité pédagogique

Les cartes fc-02, fc-05, fc-07, fc-08 et fc-11 comportent chacune plusieurs éléments de réponse (signes associés, stratégie diagnostique, conduite ou plusieurs classes thérapeutiques). Elles risquent donc de tester plusieurs notions à la fois, contrairement au principe d'une carte = une récupération principale.

- **fc-02** : plusieurs signes orientant vers le syndrome aortique sont réunis dans une même réponse.
- **fc-05** : associe l'identification de l'EP à des éléments de stratégie diagnostique.
- **fc-07** : associe critères cliniques et conduite immédiate.
- **fc-08** : associe reconnaissance diagnostique et plusieurs mesures thérapeutiques.
- **fc-11** : regroupe plusieurs classes d'antithrombotiques dans une formulation absolue ; point à traiter prioritairement dans la grille de revue médicale déjà ouverte au §9.

**Décision éditoriale :** envisager une séparation des cartes lorsque plusieurs notions indépendantes sont réellement évaluées. Ne pas créer de nouvelles réponses thérapeutiques ni modifier les affirmations cliniques avant validation médicale. Les cartes fc-01 et fc-04 recouvrent des contenus déjà présents ailleurs, mais leur répétition dans un espace de révision actif peut être intentionnelle ; elle n'est pas, à elle seule, un défaut.

### Statut

- Aucun contenu clinique du JSON n'a été modifié à la suite de cet audit.
- Les points de terminologie, de sémiologie et de traitement restent soumis à validation médicale.
- La prévalidation éditoriale du pilote reste **non terminée**.


## 11. Matrice de traçabilité — affirmation → source → limite (2026-12-25)

**Méthode :** rattachement documentaire au niveau des blocs/affirmations visibles dans le JSON. Une référence générale à une recommandation ne suffit pas à prouver toutes les affirmations d'une section. Les sources ci-dessous ont été contrôlées sur les pages éditeur/société savante ; la lecture intégrale et l'approbation clinique restent à faire. Les références ne doivent pas être présentées comme couvrant les sujets explicitement marqués « source manquante ».

| Section / affirmation à vérifier | Source primaire actuellement disponible | Couverture et limite | Action |
|---|---|---|---|
| Introduction : définition et évaluation initiale de la douleur thoracique | AHA/ACC Chest Pain 2021, DOI 10.1161/CIR.0000000000001029 | Cadre d'évaluation de la douleur thoracique ; ne justifie pas à lui seul la définition anatomique pédagogique exacte ni toutes les causes extra-cardiaques. | Vérifier la formulation et les errata 2021/2023 avant validation. |
| Symptôme : caractérisation, facteurs de risque et interrogatoire | AHA/ACC Chest Pain 2021, DOI 10.1161/CIR.0000000000001029 | Source de cadre clinique ; T.O.R.A.C. est un outil pédagogique local, pas un acronyme de recommandation. | Garder T.O.R.A.C. comme aide-mémoire et le présenter comme tel. |
| Gravité / ECG dans les 10 minutes / ECG sériés | ACC/AHA/ACEP/NAEMSP/SCAI ACS 2025, DOI 10.1161/CIR.0000000000001309 | La recommandation indique ECG dans les 10 minutes et ECG sériés si le premier est non diagnostique et suspicion persistante/évolution clinique. | Référence directe confirmée ; faire vérifier la transposition au parcours local. |
| SCA : dosage et cinétique des troponines ultrasensibles | ACC/AHA/ACEP/NAEMSP/SCAI ACS 2025, DOI 10.1161/CIR.0000000000001309 ; ESC ACS 2023, DOI 10.1093/eurheartj/ehad191 | Le guide 2025 recommande hs-cTn dès que possible et répétition à 1–2 h si valeur initiale non diagnostique. Le libellé actuel « Datent l'atteinte myocardique » n'est pas une formulation à conserver sans revue : la troponine contribue au diagnostic par valeur et cinétique, mais ne date pas à elle seule précisément l'événement. | Point prioritaire de revue médicale ; ne pas enseigner « datent » comme propriété autonome du dosage. |
| Syndrome aortique aigu : signes d'orientation et imagerie | ACC/AHA Aortic Disease 2022, DOI 10.1161/CIR.0000000000001106 | Référence primaire sur diagnostic et prise en charge du syndrome aortique ; la matrice ne prouve pas à elle seule chaque signe clinique du texte. | Relecture des signes, de la stratégie chez l'instable et du parcours d'imagerie. |
| EP : probabilité pré-test et D-dimères | ESC/ERS PE 2019, DOI 10.1093/eurheartj/ehz405 | La recommandation réserve les D-dimères à l'exclusion chez les patients à probabilité faible/intermédiaire ; valeur positive non confirmatoire. Recommandation de 2019/publiée 2020, à dater clairement. | Conserver la date exacte ; vérifier algorithme, score et adaptation grossesse/âge avec médecin. |
| Pneumothorax : diagnostic et prise en charge pleurale | BTS Pleural Disease 2023, Thorax 2023;78:s1–s42, page officielle BTS | Recommandation pleurale pertinente, mais la fiche doit citer le passage exact relatif au pneumothorax sous tension et au geste urgent ; le simple lien de page complète n'est pas une preuve d'une phrase précise. | Ajouter section/page/chapitre exact après lecture du texte intégral ; revue médicale du geste et du contexte local. |
| Péricardite / tamponnade | **Source primaire spécifique absente du tableau bibliographique actuel.** | Les recommandations ACS, aorte, EP et pleurales ne couvrent pas suffisamment diagnostic et traitement de la tamponnade/péricardite. | Ajouter une recommandation ESC dédiée aux maladies péricardiques ou une source institutionnelle récente avant validation. |
| Rupture œsophagienne (Boerhaave) | **Source primaire spécifique absente du tableau bibliographique actuel.** | Aucune des six références ne couvre de façon suffisante le diagnostic, l'antibiothérapie et la stratégie chirurgicale de la rupture œsophagienne. | Ajouter une recommandation/source institutionnelle spécialisée récente ; validation chirurgicale requise. |
| Biologie, radiographie, gaz du sang et échographie ciblée | Références variables selon l'hypothèse (ACS 2025, ESC PE 2019, ACC/AHA aorte 2022, BTS 2023) | Pas de source unique couvrant l'ensemble du bilan proposé ; le caractère systématique ou orienté doit être explicite. | Lier chaque examen à l'hypothèse et à la stabilité ; éviter de prétendre à un bilan universel. |
| Tuberculose pleuro-pulmonaire dans le contexte malgache | **Source nationale récente absente du tableau bibliographique actuel.** | Les six sources internationales ne documentent pas la prévalence, les tests ou le parcours national malgache. | Ajouter une source du Ministère de la Santé / Programme national TB ou OMS Madagascar ; valider la conduite locale. |

### Correction documentaire à effectuer dans le JSON

Le JSON de la branche du pilote contient six références racine mais aucune clé de rattachement par section. Le schéma de données de démarche n'a pas encore été vérifié pour confirmer un champ natif `sourceIds`, `references` ou équivalent au niveau des sections/blocs. **Ne pas inventer un champ JSON** : vérifier d'abord le validateur et un exemple de démarche qui utilise déjà un rattachement fin.

À défaut d'un champ natif pris en charge, utiliser une extension de schéma documentée et testée, ou afficher des références par section via le mécanisme officiellement supporté. Ne pas considérer cette matrice Markdown comme un substitut à la traçabilité visible dans l'application.

### Décision

- La bibliographie racine est un socle utile, mais elle ne couvre pas toutes les affirmations de la fiche.
- Les sections péricardite/tamponnade, rupture œsophagienne et tuberculose nécessitent des sources spécifiques avant validation.
- La phrase sur les troponines est signalée pour correction après arbitrage médical ; aucun changement de contenu clinique n'est réalisé dans cet addendum.
- La traçabilité documentaire **reste incomplète** tant que le rattachement source-affirmation n'est pas implémenté et contrôlé dans le rendu.


## 12. Mise en œuvre de la traçabilité par section — PR #704

Après vérification de `src/core/demarche.ts`, le schéma supporte bien `sections[].sources[]` avec `id`, `title`, `organization`, `year` et `url`. Le composant `SectionSources` de `fiche-view.tsx` affiche ces références au pied de chaque section. Le mécanisme est donc natif ; aucun champ inventé n'a été ajouté.

Dans la branche `fix/demarche-thorax-editorial-dedup`, le commit `62bd1fd2f71560b9c8179ecbd5373c04eff7ed13` :
- ajoute des identifiants stables `s1` à `s9` à la bibliographie racine ;
- ajoute un rattachement de sources à chacune des sept sections ;
- ajoute trois références spécifiques manquantes : ESC 2025 myocardite/péricardite, WSES 2019 urgences œsophagiennes, et le Plan stratégique national TB Madagascar 2022–2024 étendu à 2026.

Le commit `5a1188df77d5055ea133eb7c83a1fb0b73ada8d9` ajoute un test ciblé qui vérifie que chaque section a au moins une source, que chaque identifiant de section existe dans la bibliographie racine, et que les liens sont HTTPS.

### Limites résiduelles importantes

- Le rattachement est au niveau **section**, pas au niveau de chaque bloc ou phrase. Les sections longues (notamment « Démarche étiologique » et « Conduite à tenir ») exigent encore un contrôle affirmation par affirmation.
- La présence d'un lien ne prouve pas que le passage cité soutient l'affirmation. La pagination/section précise doit être consignée pendant la revue médicale.
- La recommandation ESC/ERS EP 2019 (publication 2020) est ancienne ; la date est explicitée, mais le médecin doit confirmer qu'aucune mise à jour pertinente n'a modifié le parcours retenu.
- La source TB nationale documente le contexte et le programme malgache, mais ne valide pas à elle seule les signes cliniques ou le diagnostic différentiel de tuberculose pleuro-pulmonaire.
- Les sources ESC 2025 et WSES 2019 couvrent respectivement péricardite/tamponnade et perforation œsophagienne ; les conduites thérapeutiques précises restent à relire, en tenant compte des ressources locales.

**Statut :** rattachement documentaire par section implémenté dans la branche de PR #704 ; exécution du test et vérification du rendu non encore confirmées. Prévalidation éditoriale et validation médicale restent ouvertes.
