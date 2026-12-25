# Audit ciblé des affirmations cliniques — pilote « Douleur thoracique »

- **Objet audité :** `private/content/demarches/douleur-thoracique.json`
- **Référence exacte :** branche `fix/demarche-thorax-editorial-dedup`, HEAD `7816ada5873b499bd5d2f55c5474a4b4a762cef6`
- **Nature :** audit documentaire et de cohérence source–affirmation ; aucune modification du contenu clinique.
- **Statut :** prévalidation documentaire seulement. Validation médicale humaine obligatoire avant toute correction ou publication.

## 1. Résultat exécutif

Le rattachement des sources au niveau des sections améliore la traçabilité bibliographique, mais ne démontre pas que chaque affirmation est soutenue par une recommandation précise. Cet audit isole six points à arbitrer avant la revue médicale :

1. formulation imprécise du rôle des troponines (« datent l'atteinte myocardique ») ;
2. formulation trop absolue sur l'anticoagulation, la thrombolyse et l'antiagrégation dans toute douleur thoracique ;
3. risque de contradiction avec la recommandation d'anticoagulation précoce en cas de probabilité clinique élevée/intermédiaire d'EP ;
4. formulation absolue « toute douleur thoracique reste considérée cardiaque » ;
5. absence de source directement attachée à l'affirmation sur la décompression d'un pneumothorax compressif ;
6. références bibliographiques anciennes ou générales pour certaines affirmations, sans localisateur précis (section/table/page).

Aucun de ces points n'a été corrigé dans le JSON. Les propositions ci-dessous sont des pistes de rédaction soumises au médecin relecteur.

## 2. Matrice affirmation–source

### 2.1 Troponines : « Datent l'atteinte myocardique »

- **Localisation :** `sections[id=etiologie].blocks[2].rows[1]`, cellule « Ce qu'il cherche, et son rôle ».
- **Texte actuel :** « Datent l'atteinte myocardique. Elles complètent l'ECG, elles ne le remplacent pas. »
- **Constat documentaire :** la définition universelle du dommage myocardique repose sur une troponine au-dessus du 99e percentile ; le caractère aigu est établi par une élévation et/ou une baisse dynamique. La troponine ne fournit pas à elle seule une datation précise de l'événement et une élévation n'est pas synonyme d'infarctus.
- **Source :** Fifth Universal Definition of Myocardial Infarction (2026), DOI : https://doi.org/10.1016/j.jacc.2026.07.025 ; Fourth Universal Definition (2018), https://doi.org/10.1161/CIR.0000000000000617.
- **Proposition à discuter :** « Détectent une lésion myocardique ; leur cinétique (élévation et/ou baisse) contribue à distinguer une atteinte aiguë d'une élévation chronique. Une élévation isolée ne suffit pas à diagnostiquer un infarctus. »
- **Décision attendue du médecin :** confirmer la formulation pédagogique et préciser le lien entre cinétique, délai de prélèvement, seuil du 99e percentile et diagnostic d'infarctus.

### 2.2 Interdiction générale d'antithrombotiques avant exclusion de dissection

- **Localisation :** `sections[id=conduite].blocks[1]`, callout « Ne pas se précipiter sur l'anticoagulation ».
- **Texte actuel :** « Pas d'anticoagulant, de thrombolytique ni d'antiagrégant avant d'avoir raisonnablement écarté une dissection aortique ou une cause hémorragique majeure. »
- **Constat documentaire :** la recommandation ACC/AHA 2022 sur le syndrome aortique aigu documente la prise en charge anti-impulsion (contrôle de la PA et de la fréquence, bêtabloquant IV en première intention sauf contre-indication). Le passage consulté ne formule pas cette interdiction générale des trois classes. Le texte actuel agrège anticoagulants, thrombolytiques et antiagrégants, qui n'ont pas les mêmes indications ni le même rapport bénéfice-risque.
- **Source :** 2022 ACC/AHA Guideline for the Diagnosis and Management of Aortic Disease, section 7.3.1 : https://doi.org/10.1016/j.jacc.2022.08.004.
- **Proposition à discuter :** remplacer la règle catégorique par une consigne contextualisée qui impose d'évaluer activement un syndrome aortique aigu et le risque hémorragique avant d'initier un traitement antithrombotique empirique, sans retarder le traitement d'une urgence thrombotique lorsque son indication est établie.
- **Décision attendue du médecin :** préciser quelles classes sont concernées, dans quelles situations et selon quel niveau de suspicion ; valider les exceptions et la conduite en cas de diagnostics concurrents.

### 2.3 Risque de contradiction avec l'EP à probabilité clinique élevée/intermédiaire

- **Localisation :** `sections[id=conduite].blocks[1]` et `sections[id=conduite].blocks[2].rows[2]`.
- **Texte actuel :** le callout précédent déconseille tout anticoagulant avant exclusion raisonnable d'une dissection ; la ligne « EP à haut risque » indique une anticoagulation « après évaluation du risque hémorragique ».
- **Constat documentaire :** les recommandations ESC/ERS 2019 indiquent que l'anticoagulation doit être débutée sans délai chez les patients ayant une probabilité clinique élevée ou intermédiaire d'EP pendant que le bilan diagnostique est en cours, sauf contre-indication. Les D-dimères sont destinés aux probabilités faibles/intermédiaires (ou EP-unlikely selon l'algorithme) ; ils ne doivent pas servir à exclure l'EP lorsque la probabilité clinique est élevée.
- **Source :** ESC/ERS 2019 Acute Pulmonary Embolism, section 4.4 et section 7.1.2 : https://doi.org/10.1093/eurheartj/ehz405 ; texte intégral ERS : https://publications.ersnet.org/content/erj/54/3/1901647.full.
- **Proposition à discuter :** expliciter que la décision d'anticoagulation dépend de la probabilité clinique d'EP, du risque hémorragique et de la suspicion concurrente de syndrome aortique aigu ; éviter qu'une règle générale retarde un traitement indiqué.
- **Décision attendue du médecin :** construire une règle de décision cohérente pour les diagnostics différentiels concurrents, notamment EP versus syndrome aortique aigu.

### 2.4 Formule absolue « toute douleur thoracique reste considérée cardiaque »

- **Localisation :** `sections[id=conduite].blocks[4]`, callout « À retenir ».
- **Texte actuel :** « Mais toute douleur thoracique reste considérée cardiaque jusqu'à évaluation clinique, ECG et troponines adaptés chez le patient à risque. »
- **Constat documentaire :** la recommandation AHA/ACC 2021 encadre l'évaluation du symptôme et le recours à des parcours décisionnels adaptés au risque ; la recommandation ACS 2025 impose ECG rapide et troponine chez les patients avec suspicion de SCA, mais ne justifie pas l'affirmation littérale que toute douleur thoracique est cardiaque. La phrase peut être comprise comme une règle universelle plutôt que comme une priorité de sécurité.
- **Sources :** AHA/ACC 2021 Chest Pain Guideline, https://doi.org/10.1161/CIR.0000000000001029 ; ACC/AHA/ACEP/NAEMSP/SCAI 2025 ACS Guideline, https://doi.org/10.1161/CIR.0000000000001309.
- **Proposition à discuter :** « Devant une douleur thoracique aiguë, rechercher en priorité un syndrome coronarien aigu et les autres causes cardiovasculaires ou thoraciques immédiatement menaçantes, selon le contexte clinique et le niveau de risque. »
- **Décision attendue du médecin :** choisir une formulation qui conserve le réflexe de sécurité sans présenter une présomption diagnostique universelle.

### 2.5 Pneumothorax compressif : décompression sans attendre l'imagerie

- **Localisation :** `sections[id=etiologie].blocks[3]` et `redFlags[2]`.
- **Texte actuel :** « Devant une instabilité ou une suspicion de pneumothorax compressif, la décompression se décide sur la clinique. L'imagerie ne doit pas retarder l'exsufflation ni la réanimation. »
- **Constat documentaire :** le principe est cohérent avec les pratiques d'urgence, mais la bibliographie actuelle cite la recommandation BTS 2023 sur les maladies pleurales sans localiser le passage précis. Le texte BTS 2023 doit être vérifié quant à son champ et à son applicabilité au pneumothorax compressif en situation instable ; ne pas lui attribuer une recommandation non retrouvée.
- **Source actuellement associée :** BTS Guideline for Pleural Disease 2023, https://www.brit-thoracic.org.uk/clinical-resources/guidelines/pleural-disease-full-guideline/.
- **Décision attendue du médecin :** fournir la recommandation d'urgence exacte (référentiel de traumatologie/réanimation pertinent si nécessaire), préciser la terminologie du geste et vérifier le protocole local malgache.

### 2.6 Tamponnade et rupture œsophagienne : couverture documentaire partielle

- **Tamponnade — localisation :** `sections[id=etiologie].blocks[1].rows[4]`, `redFlags[3]`.
  - Le guide ESC 2025 décrit le diagnostic de tamponnade comme clinique, confirmé par l'imagerie échocardiographique ; l'échocardiographie transthoracique est généralement l'imagerie initiale.
  - Source : ESC 2025 Myocarditis and Pericarditis, section 11.8.2 et tableau 17 : https://academic.oup.com/eurheartj/article/46/40/3952/8234483.
  - À vérifier par le médecin : formulation exacte du geste urgent, conditions de péricardiocentèse et transfert en milieu expert.
- **Rupture œsophagienne — localisation :** `sections[id=etiologie].blocks[1].rows[5]`, `sections[id=conduite].blocks[2].rows[5]`, `redFlags[4]`.
  - La recommandation WSES 2019 identifie le scanner avec contraste IV et l'œsophagographie-TDM comme examens de choix en cas de suspicion de perforation œsophagienne ; elle insiste sur le diagnostic rapide et la prise en charge spécialisée.
  - Source : WSES Esophageal Emergencies 2019 : https://doi.org/10.1186/s13017-019-0245-2.
  - À vérifier par le médecin : précision du protocole d'imagerie, antibiothérapie, critères de traitement non opératoire et délai de l'avis chirurgical.

## 3. Vérifications déjà étayées par les sources consultées

- **SCA :** ECG acquis et interprété dans les 10 minutes ; ECG répétés si premier ECG non diagnostique et suspicion persistante/aggravation ; hs-cTn dès que possible ; si résultat initial non diagnostique, répétition à 1–2 h pour hs-cTn ou 3–6 h pour troponine conventionnelle. Source : ACC/AHA/ACEP/NAEMSP/SCAI 2025, section 3.1.2, https://doi.org/10.1161/CIR.0000000000001309.
- **Syndrome aortique aigu :** prise en charge anti-impulsion, surveillance en soins intensifs, objectif de PAS <120 mmHg ou la plus basse permettant la perfusion d'organe, FC cible 60–80/min ; bêtabloquant IV initial sauf contre-indication. Source : ACC/AHA 2022, section 7.3.1, https://doi.org/10.1016/j.jacc.2022.08.004.
- **EP :** stratégie diagnostique basée sur la probabilité clinique ; D-dimères en probabilité faible/intermédiaire ; pas de D-dimères si probabilité clinique élevée ; anticoagulation sans délai en probabilité élevée/intermédiaire pendant le bilan si pas de contre-indication. Source : ESC/ERS 2019, https://doi.org/10.1093/eurheartj/ehz405.
- **Troponines :** dommage myocardique défini par une troponine au-dessus du 99e percentile ; aigu si variation dynamique ascendante et/ou descendante ; une élévation ne suffit pas à conclure à un infarctus. Source : Fifth Universal Definition of MI 2026, https://doi.org/10.1016/j.jacc.2026.07.025.

## 4. Limites et actions avant validation médicale

1. Les sources de la PR #704 sont rattachées à la section, pas à chaque affirmation. Une association de section ne vaut pas preuve de soutien phrase par phrase.
2. Ajouter, après vérification, des localisateurs précis (section, tableau, recommandation, page) aux affirmations cliniques sensibles.
3. Faire arbitrer les six points de la matrice par un médecin senior avant toute modification du JSON.
4. Après arbitrage, modifier les formulations seulement avec validation documentée, puis ajouter des tests de non-régression sur les formulations validées.
5. Garder le statut de validation médicale en attente jusqu'à une revue humaine signée sur le hash exact du contenu.

**Aucune validation médicale n'est revendiquée par cet audit.**


## 5. Hygiène de diff et métadonnées éditoriales

- **Localisation :** racine du JSON, champ `updatedAt`.
- **Valeur observée :** `2026-12-04`, alors que la PR #704 modifie l'introduction et la bibliographie le 25 décembre 2026 (les sources racine portent `verifiedAt: 2026-12-25`).
- **Constat :** la date de dernière modification éditoriale paraît donc obsolète. Elle ne doit toutefois pas être confondue avec une date de validation médicale.
- **Action proposée :** demander au responsable éditorial si `updatedAt` désigne la dernière modification du fichier ; si oui, le mettre à jour à la date du changement, tout en conservant explicitement `reviewStatus` en attente et sans incrémenter une version médicale.
- **Hygiène de diff :** le patch de la PR #704 pour le JSON atteint environ 50 Ko alors que le fichier fait environ 61 Ko. Une partie importante du diff provient de la réindentation d'objets et de tableaux sans changement de sens. Cela rend la revue clinique plus difficile.
- **Action proposée :** réduire le bruit de formatage dans une passe séparée, afin que le diff final fasse ressortir les suppressions éditoriales et les ajouts de références, sans modifier les données cliniques.



## 6. Complément de vérification — pneumothorax compressif et troponines

### 6.1 Pneumothorax compressif : recommandation NICE directement localisée

La référence BTS 2023 n'est pas la meilleure référence principale pour justifier la décompression avant imagerie en cas de pneumothorax compressif instable. Une recommandation NICE dédiée au traumatisme thoracique donne un seuil opérationnel explicite :

- **NICE NG39, recommandation 1.3.1 :** utiliser l'évaluation clinique pour diagnostiquer un pneumothorax à des fins de triage ou d'intervention.
- **NICE NG39, recommandation 1.3.4 :** ne réaliser la décompression devant une suspicion de pneumothorax compressif en préhospitalier que s'il existe une instabilité hémodynamique ou une détresse respiratoire sévère.
- **NICE NG39, recommandation 1.4.1 :** réaliser la décompression avant l'imagerie en milieu hospitalier uniquement en présence d'une instabilité hémodynamique ou d'une détresse respiratoire sévère.
- **NICE NG39, recommandation 1.4.2 :** thoracostomie ouverte suivie d'un drain thoracique pour la décompression hospitalière.

**Source primaire :** NICE NG39, *Major trauma: assessment and initial management*, recommandations 1.3.1–1.3.6 et 1.4.1–1.4.2, pages 5–7 du PDF (publication initiale 2016, version PDF © 2025) : https://www.nice.org.uk/guidance/ng39/resources/major-trauma-assessment-and-initial-management-pdf.

**Conséquence éditoriale :** la formulation du chapitre devrait préciser le contexte et le seuil d'intervention. « Toute suspicion » ne suffit pas à justifier une décompression avant imagerie : NICE réserve cette conduite aux patients instables ou en détresse respiratoire sévère. Cette recommandation porte sur le traumatisme majeur ; son extrapolation au pneumothorax spontané doit être validée par le médecin et un référentiel adapté.

### 6.2 Troponines : précision du référentiel 2026

La Fifth Universal Definition of Myocardial Infarction (2026) définit une lésion myocardique aiguë par une hausse et/ou une baisse de la troponine avec au moins une valeur au-dessus du 99e percentile supérieur de référence, avec seuils spécifiques du sexe. Elle précise qu'une lésion myocardique aiguë peut être ischémique ou non ischémique ; le diagnostic d'infarctus exige que les critères d'ischémie soient également remplis.

- **Localisateurs :** section 6.1 « Acute myocardial injury » ; section 6.2 « Chronic myocardial injury » ; section 14 « Cardiac biomarkers ».
- **Source :** Mills NL et al. *Fifth Universal Definition of Myocardial Infarction*. J Am Coll Cardiol. 2026;88(11):1314–1368. DOI : https://doi.org/10.1016/j.jacc.2026.07.025.
- **Formulation pédagogique proposée :** « Une troponine au-dessus du 99e percentile définit une lésion myocardique. Sa hausse et/ou sa baisse sur des prélèvements sériés indique le caractère aigu ; elle ne suffit pas, à elle seule, à conclure à un infarctus. Le diagnostic d'infarctus nécessite des arguments d'ischémie. »

La proposition de reformulation reste soumise à validation médicale, notamment pour son niveau de détail dans une fiche d'orientation diagnostique.

## 7. Rectification bibliographique à conserver

La recommandation américaine ACS 2025 est publiée avec le DOI **10.1161/CIR.0000000000001309** dans Circulation et le DOI **10.1016/j.jacc.2024.11.009** dans JACC. Les deux DOI correspondent à la même guideline, selon la revue de publication. Le contenu de la PR #704 cite le DOI Circulation ; la vérification de la section 3.1.2 a été faite sur la version JACC, qui donne les mêmes recommandations sur l'ECG dans les 10 minutes, les ECG répétés et les délais de répétition de troponine.


## 8. Localisateurs confirmés — tamponnade, perforation œsophagienne et contexte TB

### 8.1 Tamponnade cardiaque

- **Diagnostic :** ESC 2025, section 11.8.2 « Aetiology and diagnosis » : diagnostic clinique reposant sur l'histoire, les symptômes et signes, avec confirmation par imagerie échocardiographique (tableau 17).
- **Traitement :** ESC 2025, section 11.8.3 « Therapy » : drainage du liquide péricardique ; péricardiocentèse à l'aiguille, idéalement guidée par échographie ou fluoroscopie, sans délai chez le patient instable ; drainage chirurgical dans certaines situations (notamment péricardite purulente ou saignement intrapéricardique).
- **Source :** 2025 ESC Guidelines for the management of myocarditis and pericarditis, sections 6.3.2.1 et 11.8.2–11.8.3 : https://academic.oup.com/eurheartj/article/46/40/3952/8234483.
- **Point de vigilance :** la fiche doit distinguer les signes évocateurs, la confirmation échocardiographique et la décision de drainage urgent. La péricardiocentèse est un geste à risque qui relève d'un opérateur expérimenté ; ne pas transformer la fiche d'orientation en protocole de geste.

### 8.2 Perforation œsophagienne

- **Imagerie :** WSES 2019, section « What are the appropriate laboratory and imaging studies? » : TDM avec contraste IV et TDM-œsophagographie sont les examens d'imagerie de choix en cas de suspicion de perforation œsophagienne (Grade 1C), chez le patient stable.
- **Délai :** le texte souligne qu'un retard diagnostique compromet le pronostic et que la présentation clinique et biologique initiale peut être non spécifique.
- **Source :** Chirica M, et al. *Esophageal emergencies: WSES guidelines*. World J Emerg Surg. 2019;14:26. https://doi.org/10.1186/s13017-019-0245-2.
- **Point de vigilance :** la fiche doit éviter de laisser entendre que l'absence de signes biologiques initiaux exclut la perforation. L'imagerie et l'avis spécialisé sont à organiser en fonction de la stabilité hémodynamique.

### 8.3 Tuberculose : portée exacte de la source nationale

- **Source :** Ministère de la Santé Publique de Madagascar, PNLT, *Plan stratégique national de lutte contre la tuberculose à Madagascar 2022–2024, extension jusqu'en 2026*.
- **Localisateur vérifié :** section 2.1 « Cadrage stratégique jusqu'en 2026 » ; le document établit les priorités nationales de dépistage précoce, de diagnostic de qualité et d'accès aux outils diagnostiques.
- **Limite :** ce plan stratégique est une source de contexte programmatique malgache ; il ne suffit pas à justifier à lui seul la présentation clinique « toux, sueurs nocturnes, amaigrissement, fièvre vespérale » ni la démarche diagnostique d'une TB pleurale. Il faut une source clinique TB/pleurésie (OMS ou recommandation nationale clinique) pour ces affirmations.
- **Source :** https://extranet.who.int/cpcd/sites/default/files/public_file_repository/MDG_Madagascar_National-Strategic-Plan-TB_2022-2026.pdf.
- **Action :** conserver le document national pour l'encadré de contexte et rechercher une recommandation clinique distincte avant d'associer cette source aux symptômes ou au diagnostic de TB pleurale.



### 8.4 Mise à jour des références TB disponibles au 25 décembre 2026

Une nouvelle édition des recommandations OMS est désormais publiée : *WHO consolidated guidelines on tuberculosis: Module 3: Diagnosis, 2nd edition*, publiée le **3 novembre 2026** (ISBN 978-92-4-012542-1). Elle doit être considérée comme la référence OMS la plus récente pour les tests diagnostiques de TB ; la première édition 2025 ne doit plus être présentée comme la dernière édition.

- **Page officielle de publication :** https://www.who.int/publications/i/item/9789240125421.
- **Limite de cette vérification :** le PDF de la deuxième édition n'a pas pu être consulté dans le navigateur de recherche pendant cet audit ; aucune recommandation spécifique de cette édition n'est donc attribuée ici.
- **Référence OMS antérieure exploitable pour la présentation clinique :** *WHO operational handbook on tuberculosis, Module 3: Diagnosis*, tableau 4.6 « Typical clinical features of extrapulmonary TB and suggested investigations » : pour la TB pleurale, matité à la percussion et diminution du murmure vésiculaire, avec ou sans douleur pleurétique ; investigations proposées : radiographie thoracique, échographie si disponible, ponction pleurale avec analyse biochimique et cellulaire, test moléculaire rapide Xpert MTB/RIF ou Ultra, culture si disponible et prélèvements respiratoires.
- **Référence OMS 2025 pour le diagnostic initial :** WHO consolidated guidelines on tuberculosis, Module 3: Diagnosis (2025), recommandation 4 : tests moléculaires automatisés de faible complexité sur tissu ganglionnaire, tissu/liquide pleural, liquide synovial, péritonéal ou péricardique pour le diagnostic initial de TB extrapulmonaire, plutôt que microscopie ou culture seules.
- **Action éditoriale :** remplacer la référence de travail OMS 2025 par l'édition 2026 après extraction et vérification de la recommandation correspondante ; conserver le manuel opérationnel pour la sémiologie uniquement si aucun tableau plus récent ne le remplace.



## 9. Audit complémentaire — conduite à tenir, red flags, mnémotechniques et flashcards

Audit réalisé sur le JSON de la branche `fix/demarche-thorax-editorial-dedup` (PR #704), sans modification du contenu clinique. Les localisateurs ci-dessous désignent les objets du JSON, pas des lignes immuables.

### 9.1 Conduite à tenir : points à arbitrer

| Localisation | Formulation / constat | Analyse documentaire et décision attendue |
|---|---|---|
| `sections[id=conduite].blocks[1]` | « Pas d'anticoagulant, de thrombolytique ni d'antiagrégant avant d'avoir raisonnablement écarté une dissection aortique ou une cause hémorragique majeure. » | La précaution est pertinente si un syndrome aortique aigu ou un saignement majeur est réellement suspecté, mais elle ne doit pas devenir une interdiction générale. La même fiche recommande l'aspirine dans le SCA si la dissection n'est pas suspectée et l'anticoagulation dans l'EP à haut risque après évaluation du risque hémorragique. Le médecin doit définir une formulation conditionnelle, fondée sur le diagnostic différentiel et la balance bénéfice-risque, plutôt qu'une règle universelle. |
| `sections[id=conduite].blocks[2].rows[2]` | EP à haut risque : « anticoagulation après évaluation du risque hémorragique » ; « reperfusion ou thrombolyse si choc sans contre-indication ». | À préciser : dans l'EP à probabilité clinique élevée/intermédiaire, l'anticoagulation est recommandée sans délai pendant le bilan si absence de contre-indication (ESC/ERS 2019, section 6.7). En choc, la stratégie de reperfusion dépend du contexte et des contre-indications ; la fiche ne doit pas laisser croire que la thrombolyse est automatique. Le diagnostic différentiel avec syndrome aortique aigu doit rester explicite. |
| `sections[id=conduite].blocks[2].rows[1]` | Syndrome aortique aigu : contrôle de la fréquence et de la PA sous surveillance. | Formulation trop peu opérationnelle pour un étudiant : l'ACC/AHA 2022 décrit une prise en charge anti-impulsion, bêtabloquant IV en première intention sauf contre-indication, cible FC 60–80/min et PAS <120 mmHg ou plus basse permettant la perfusion. Décider si ces objectifs doivent figurer dans la fiche d'orientation ou rester dans une fiche thérapeutique dédiée. |
| `sections[id=conduite].blocks[2].rows[3]`, `sections[id=etiologie].blocks[2]`, flashcard `fc-07`, mnémonique `AIR` | Décompression « immédiate » sur asymétrie thoracique / diminution unilatérale du murmure / suspicion clinique. | Les signes isolés ne suffisent pas à définir le seuil d'un geste invasif. NICE NG39 recommande, dans le contexte de traumatisme majeur, une décompression pré-imagerie en présence d'instabilité hémodynamique ou de détresse respiratoire sévère (1.4.1), et une thoracostomie ouverte suivie d'un drain (1.4.2). Cette recommandation ne couvre pas à elle seule le pneumothorax spontané. Faire valider le seuil, le contexte et la terminologie du geste par un urgentiste/réanimateur et un référentiel adapté. |
| `sections[id=conduite].blocks[2].rows[4]` et `redFlags[3]` | Tamponnade : échographie urgente et péricardiocentèse urgente/en milieu expert. | Globalement cohérent avec ESC 2025 : diagnostic clinique confirmé par échocardiographie ; drainage sans délai chez le patient instable, par opérateur expérimenté et sous guidage si possible. Préserver la distinction entre suspicion, confirmation échographique et indication de drainage. |
| `sections[id=conduite].blocks[2].rows[5]`, `redFlags[4]` | Rupture œsophagienne : jeûne, antibiothérapie large spectre, avis chirurgical urgent. | Les mesures initiales et l'avis spécialisé sont cohérents avec l'urgence, mais l'examen d'imagerie est trop générique. WSES 2019 identifie la TDM avec contraste IV et la TDM-œsophagographie comme examens de choix chez le patient stable. Faire préciser la formulation de l'imagerie et les conditions de stabilité. |

### 9.2 Examens complémentaires : précision nécessaire

- `sections[id=etiologie].blocks[2].rows[1]` — « Les troponines de haute sensibilité sériées datent l'atteinte myocardique » : formulation incorrecte/imprécise. La troponine ne date pas seule l'atteinte. Selon la Fifth Universal Definition of MI (2026), une valeur au-dessus du 99e percentile définit une lésion myocardique ; une hausse et/ou baisse dynamique indique le caractère aigu. Le diagnostic d'infarctus exige en plus des éléments d'ischémie. Proposition déjà documentée en §6.2 ; à faire valider avant remplacement.
- `sections[id=etiologie].blocks[2].rows[5]` — angio-TDM « EP et syndrome aortique aigu chez le patient stable » : préciser qu'il s'agit de protocoles d'acquisition adaptés à la question clinique ; « angio-TDM thoracique » n'est pas un examen interchangeable couvrant automatiquement les deux diagnostics.
- `sections[id=etiologie].blocks[2].rows[6]` — échographie ciblée : utile notamment si instabilité, mais ne pas présenter l'absence de signe échographique comme excluant à elle seule une EP ou un syndrome aortique aigu. Faire préciser les limites et le contexte d'utilisation.
- `sections[id=conduite].blocks[0]` — « remplissage prudent et titré en cas de choc » : bon principe de prudence, mais le type de choc doit être recherché ; éviter de suggérer un remplissage systématique, notamment en tamponnade, EP avec défaillance VD ou insuffisance cardiaque.

### 9.3 Red flags et couverture des six causes

Les cinq `redFlags` couvrent les six causes annoncées dans l'objectif, mais la couverture est inégale :
- SCA : ligne dédiée.
- Syndrome aortique aigu : ligne dédiée.
- EP et pneumothorax : regroupés dans une même ligne ; utile pour le triage, mais les critères de gravité et les conduites diffèrent. Envisager deux lignes distinctes.
- Tamponnade : ligne dédiée.
- Rupture œsophagienne : ligne dédiée.

La liste n'est donc pas incomplète au regard des six diagnostics, mais elle ne met pas clairement en évidence le pneumothorax compressif comme urgence de décompression, ni l'EP à haut risque comme situation de choc. Proposition : séparer EP et pneumothorax et préciser les signes de gravité, après arbitrage médical.

### 9.4 Mnémotechniques

- **T.O.R.A.C.** : cinq lettres correspondent à cinq dimensions explicites de l'interrogatoire ; cohérent comme aide-mémoire, sans prétendre remplacer un interrogatoire complet.
- **DANGER** : « N — No air » est une expression anglaise dans un acronyme français ; formulation hétérogène et pédagogiquement faible. À franciser ou à remplacer, sans changer la liste des diagnostics sans validation.
- **3 E** : « Enzymes — troponines sériées » est une terminologie datée ; préférer le terme « biomarqueurs » ou « troponines cardiaques hypersensibles » si le médecin valide la cohérence pédagogique.
- **A.I.R.** : « Asymétrie thoracique » et « respiration diminuée d'un côté » sont peu spécifiques ; l'acronyme ne doit pas être appris comme un critère autonome de décompression. Revoir avec un urgentiste/réanimateur.

### 9.5 Flashcards à corriger ou scinder après arbitrage

| Carte | Problème | Travail requis |
|---|---|---|
| `fc-02` | Regroupe asymétrie des pouls/PA, souffle aortique nouveau et douleur brutale maximale. | Peut être scindée en signe d'alerte et faisceau d'arguments ; vérifier que le souffle n'est pas présenté comme obligatoire. |
| `fc-05` | Regroupe présentation clinique, probabilité clinique, angio-TDM et place des D-dimères. | Scinder en orientation clinique et stratégie diagnostique selon probabilité/stabilité. |
| `fc-07` | Le recto demande le seuil de décompression ; le verso utilise des signes isolés et une formulation absolue. | Réécrire après validation du seuil clinique, du contexte traumatique/spontané et du geste. |
| `fc-08` | Regroupe diagnostic, urgence, jeûne, antibiothérapie, réanimation et chirurgie. | Scinder reconnaissance clinique et premières mesures ; vérifier protocole local et imagerie. |
| `fc-11` | « Que ne faut-il jamais administrer avant d'écarter une dissection ? » puis interdiction absolue de trois classes. | Bloquant : formulation trop absolue et potentiellement contradictoire avec les indications de l'aspirine dans le SCA et de l'anticoagulation dans l'EP. Reformuler autour de la suspicion réelle de syndrome aortique aigu/saignement et de la décision médicale individualisée. |
| `fc-12` | Symptômes de TB présentés comme contexte malgache, mais le plan national cité ne justifie pas la sémiologie. | Associer une source clinique OMS/nationale effectivement consultée ; vérifier la deuxième édition OMS 2026 avant de la citer comme référence actuelle. |

### 9.6 Décision de prévalidation

- **Bloquant avant revue médicale :** `fc-11`, l'énoncé sur les troponines, le seuil de décompression pneumothorax, et les formulations absolues de traitement.
- **À améliorer avant revue médicale :** séparation EP/pneumothorax dans les red flags, précision de l'imagerie pour perforation œsophagienne et angio-TDM, clarification des mnémoniques DANGER/AIR, découpage des flashcards composites.
- **Aucune modification du JSON clinique n'est autorisée par cet audit.** Les propositions restent à arbitrer par un médecin senior ; le statut de validation médicale demeure en attente.


## 10. Réduction du bruit de formatage — PR #704

Le JSON du pilote a été remis au formatage compact déjà utilisé sur `main` pour les tableaux courts et les objets simples, sans modifier les données.

- Avant : 60 974 caractères / 1 547 lignes.
- Après : 57 090 caractères / 1 253 lignes.
- Vérification effectuée avant écriture : aller-retour JSON (parse puis comparaison structurelle sérialisée) identique au contenu source de la branche.
- Le patch de la PR #704 pour le JSON est passé d'environ 50 156 à 19 847 caractères.
- Les modifications sémantiques prévues (nettoyage éditorial et sources) sont conservées ; cette passe ne modifie aucun diagnostic, signe, examen ou traitement.
- Le SHA de tête de la PR #704 est maintenant `ed1015277486dde924ee2a52bd008e116732710d`.

Cette vérification confirme l'équivalence des données JSON, pas la validité clinique ni l'exécution des tests. Aucun workflow GitHub Actions n'a été retourné pour ce nouveau SHA au moment du contrôle.
