# Audit documentaire des affirmations — pilote « Douleur thoracique »

- **Objet :** `private/content/demarches/douleur-thoracique.json`
- **Snapshot audité initial :** fichier JSON SHA `28be8d701f66d403e6691f5d04bbd19079a35354` ; branche `fix/chest-pain-source-audit-remediation-20261226`. **Actualisation PE 2026 :** voir le fichier courant de la branche et la source s15 ; revalider le SHA final avant toute revue.
- **Date de vérification des sources :** 26 décembre 2026.
- **Nature :** audit documentaire source–affirmation et correction éditoriale pré-revue.
- **Statut :** aucune validation médicale humaine revendiquée. La revue médicale signée reste obligatoire avant publication.

## 1. Corrections réalisées avant revue humaine

1. **Troponines :** remplacement de « datent l'atteinte myocardique » par une formulation fondée sur le 99e percentile supérieur de référence (seuil adapté au sexe et à la méthode), la cinétique ascendante/descendante et la nécessité d'arguments d'ischémie pour diagnostiquer un infarctus.
2. **Antithrombotiques :** suppression de l'interdiction générale « anticoagulant, thrombolytique et antiagrégant ». Le texte impose désormais d'évaluer le syndrome aortique aigu et le risque hémorragique, sans effacer les indications spécifiques d'aspirine dans le SCA ou d'anticoagulation dans l'EP.
3. **Embolie pulmonaire :** clarification de la distinction entre probabilité clinique prétest et stratification du risque ; l'anticoagulation pendant le bilan est reliée à une probabilité clinique élevée/intermédiaire, en l'absence de contre-indication.
4. **Pneumothorax compressif :** le geste avant imagerie est conditionné à l'instabilité hémodynamique ou à une détresse respiratoire sévère ; une asymétrie ou une diminution unilatérale du murmure isolée n'est pas présentée comme suffisante.
5. **Red flags :** séparation de l'EP et du pneumothorax en deux entrées distinctes.
6. **Imagerie :** distinction explicite entre angio-TDM pulmonaire (EP) et angio-TDM aortique (syndrome aortique aigu).
7. **Douleur thoracique :** suppression de la formulation contradictoire qui assimilait toute douleur thoracique à une douleur cardiaque.
8. **Tuberculose :** reformulation des symptômes généraux et ajout des signes orientant vers une pleurésie tuberculeuse ; le plan stratégique malgache est conservé comme source de contexte, pas comme preuve clinique.
9. **Métadonnées :** `updatedAt` est aligné sur la modification éditoriale du 26 décembre 2026. Cela ne constitue pas une date de revue médicale.
10. **Embolie pulmonaire :** ajout de la recommandation multisociétés AHA/ACC 2026, avec précision sur les D-dimères chez les patients stables à probabilité clinique faible/intermédiaire (<50 %), le seuil ajusté à l'âge et l'algorithme YEARS validé. La recommandation ESC/ERS 2019 est conservée comme référence européenne complémentaire.

## 2. Matrice de vérification source–affirmation

| Domaine | Référence primaire et localisateur | Portée retenue dans le contenu |
|---|---|---|
| Lésion myocardique / infarctus | Fifth Universal Definition of MI 2026, sections 5, 6.1 et 6.2 | Une troponine au-dessus du 99e percentile supérieur de référence définit une lésion ; une hausse/baisse dynamique caractérise une lésion aiguë. Le diagnostic d'infarctus exige également des éléments d'ischémie. |
| SCA | ACC/AHA/ACEP/NAEMSP/SCAI ACS Guideline 2025, section 3.1.2 | ECG acquis et interprété dans les 10 minutes ; ECG répétés selon symptômes/évolution ; hs-cTn préférée, stratégie sériée adaptée à l'essai. La reperfusion d'un STEMI ne doit pas attendre le résultat de la troponine. |
| Syndrome aortique aigu | ACC/AHA Aortic Disease Guideline 2022, section 7.3.1 | Prise en charge anti-impulsion, bêtabloquant IV initial sauf contre-indication, cible de PAS <120 mmHg ou la plus basse assurant la perfusion, FC cible 60–80/min. Cette section ne justifie pas une interdiction universelle de toutes les classes antithrombotiques. |
| EP | ESC/ERS Acute PE Guideline 2019, section 4.4 et section 6.2.1 ; recommandations 6.6–6.7 | D-dimères selon probabilité clinique ; anticoagulation pendant le bilan si probabilité clinique élevée/intermédiaire, sauf contre-indication ; reperfusion selon le risque et l'instabilité. Le numéro correct pour l'anticoagulation initiale est **6.2.1**, et non 7.1.2. |
| EP — actualisation 2026 | AHA/ACC/ACCP/ACEP/CHEST/SCAI/SHM/SIR/SVM/SVN Acute PE Guideline 2026, section 3.1.1–3.1.2 | Chez l'adulte à probabilité clinique faible/intermédiaire (<50 %), seuil de D-dimères ajusté à l'âge (âge × 10 µg/L FEU) ; l'algorithme YEARS peut aider à éviter l'imagerie chez certains patients. Imagerie recommandée si probabilité élevée (>50 %) ou D-dimères au-dessus du seuil ; CTPA préférée à la scintigraphie V/Q dans la plupart des situations. |
| Pneumothorax compressif traumatique | NICE NG39, recommandations 1.3.1–1.3.6 et 1.4.1–1.4.2 | En préhospitalier, décompression seulement si instabilité hémodynamique ou détresse respiratoire sévère (1.3.4) ; à l'hôpital, avant imagerie seulement dans ces situations (1.4.1). Cette recommandation est spécifique au traumatisme majeur et n'est pas extrapolée comme protocole complet du pneumothorax spontané. |
| Tamponnade | ESC Myocarditis and Pericarditis Guideline 2025, sections 11.8.2–11.8.3 | Diagnostic clinique confirmé par échocardiographie ; drainage sans délai chez le patient instable, par un opérateur expérimenté et avec guidage échographique/fluoroscopique si possible. |
| Perforation œsophagienne | WSES Esophageal Emergencies 2019, section « What are the appropriate laboratory and imaging studies? » | TDM avec contraste IV et TDM-œsophagographie comme examens d'imagerie de choix (Grade 1C) en cas de suspicion ; la TDM-œsophagographie est particulièrement décrite chez le patient stable. |
| Tuberculose pulmonaire | OMS, fiche Tuberculosis 2026 | Toux persistante, douleur thoracique, asthénie, amaigrissement, fièvre et sueurs nocturnes sont des symptômes possibles ; ils ne sont pas spécifiques. |
| Tuberculose pleurale | OMS, Operational handbook on TB, Module 3: Diagnosis, tableau 4.6 (2022) | Matité à la percussion et diminution du murmure vésiculaire, avec ou sans douleur pleurétique ; investigations proposées incluant imagerie et prélèvement pleural. |
| Diagnostic TB actualisé | OMS, Consolidated guidelines on TB, Module 3: Diagnosis, 2e édition, 3 novembre 2026 | Référence diagnostique OMS la plus récente ; nouvelles recommandations sur les tests moléculaires proches du point de soins, les écouvillons lingual et le pooling d'expectorations. Le document n'est pas utilisé pour attribuer une sémiologie pleurale. |

## 3. Points à arbitrer lors de la revue médicale finale

- Vérifier la formulation des indications antithrombotiques dans les situations où EP et syndrome aortique aigu restent simultanément possibles.
- Confirmer le référentiel principal à retenir pour l'EP dans le contexte malgache (ESC/ERS 2019 ou AHA/ACC multisociétés 2026), et la disponibilité locale des dosages FEU, des seuils ajustés à l'âge et des outils YEARS.
- Confirmer la terminologie du geste de décompression et son seuil dans les protocoles d'urgence utilisés à Madagascar ; NICE NG39 concerne le traumatisme majeur.
- Vérifier le parcours diagnostique de la tuberculose disponible localement (tests moléculaires, radiographie, échographie et ponction pleurale selon ressources).
- Confirmer que le niveau de détail des objectifs, red flags, tableaux et flashcards est adapté au niveau de l'étudiant.
- Revalider toutes les affirmations du fichier sur le hash exact soumis à revue ; l'audit documentaire ne remplace pas cette validation.

## 4. Garde-fous

- Aucun champ de validation humaine, signature ou statut de revue n'est modifié.
- Aucun contenu n'est déclaré médicalement validé ou prêt à être publié sur la seule base des tests.
- Les sources citées au niveau d'une section ne prouvent pas automatiquement chaque phrase de cette section : la matrice ci-dessus précise les localisateurs utilisés pour les points sensibles.
- Le test `scripts/chest-pain-content-safety.test.mjs` verrouille les corrections critiques contre les régressions éditoriales.
