# Protocole de validation clinique du contenu

Ce document décrit publiquement comment le contenu médical d'Optimus est produit,
contrôlé et corrigé. Il est résumé dans l'application sur la page `/validation-clinique`.

- Version du contenu médical : `v2026.10-Mada` (source unique : `src/content/medical-version.ts`, conservée faute de nouveau cycle de revue médicale complète attesté)
- Registre éditorial mis à jour le : 2026-11-08 (source : `src/content/data/editorial-registry.json`, date affichée via `src/content/medical-version.ts`)
- Dernière mise à jour documentaire de ce protocole : 2026-12-25 (mise à jour de traçabilité, pas une date de validation médicale)
- Dernière revue humaine signée des fiches pathologies/signes : aucune au snapshot du 2026-12-25 ; les 346 fiches de ce périmètre restent `pending-medical-review`

## État de traçabilité des fiches pathologies et signes (snapshot 2026-12-25)

Le manifeste `docs/clinical-review-manifest.json`, généré depuis
`private/content`, recense :

- **346 fiches** : 236 pathologies et 110 signes ;
- **346** `pending-medical-review`, **0** avec revue humaine signée dans ce périmètre ;
- **346 PASS structurels**, **0 erreur** et **0 avertissement** au validateur du manifeste.

Ces résultats décrivent des contrôles de structure et de traçabilité uniquement.
Ils ne certifient ni l'exactitude clinique, ni l'actualité des recommandations,
ni l'autorisation de publication. Aucun statut de revue n'est modifié par ce
snapshot. La version médicale reste donc `v2026.10-Mada` jusqu'à un cycle de
relecture documenté conforme au processus humain.

## Position

Optimus est un **outil éducatif** destiné aux étudiants en médecine. Il ne pose aucun
diagnostic, ne prescrit rien et ne fournit aucune conduite à tenir. Une suite de tests
automatisés ne constitue jamais, à elle seule, une validation médicale : la relecture
humaine reste la règle, et sa trace est publique.

## Cycle de validation

1. **Sources par fiche.** Chaque question, cas clinique et deck référence au moins une
   source médicale (portails officiels, sociétés savantes), rendue sous le contenu par
   `MedicalSources` et `ContentTrustCard`. Le garde-fou `scripts/content-quality.test.mjs`
   rejette toute question sans source.
2. **Garde-fous automatisés.** `scripts/editorial-registry.test.mjs` verrouille le registre
   éditorial (identités, périmètres, chevauchements déclarés) ; `scripts/deck-review-status.test.mjs`
   garantit que le statut de revue affiché dans l'UI reflète exactement le registre.
3. **Relecture humaine.** Les items prioritaires sont relus par un médecin. Le statut de
   chaque deck est public et daté, sans sur-claim :
   - `structural_only` — structure vérifiée, relecture médicale prioritaire en cours ;
   - `priority_items_reviewed` — items prioritaires relus par un médecin (date publiée) ;
   - `fully_reviewed` — revue complète, avec relecteur et sources de revue déclarés.
4. **Signalement.** Une erreur signalée depuis l'application (bouton de signalement sous
   le contenu) déclenche la procédure `docs/medical-content-correction.md` : masquage
   immédiat du contenu concerné, correction par un relecteur humain qualifié, puis
   `npm run release:check` avant republication.

## Optimus Clinical AI

« Optimus Clinical AI » est un **tuteur pédagogique** : il commente la progression et
oriente la révision. Il ne produit ni diagnostic, ni conduite à tenir, et n'est pas un
dispositif médical au sens réglementaire.

## Références de lecture créditées

- **ECG** : J. Hampton, *The ECG Made Easy* (Elsevier) — crédit affiché sur la page ECG ;
  le moteur `src/lib/ecg/analyzeEcg.ts` cite la même référence.
- **Cardiologie** : recommandations de la Société européenne de cardiologie (ESC).
- **Sources généralistes** : portails référencés dans `src/content/medical-sources.ts`.

## Unités standardisées

Le contenu clinique suit une convention **SI-first** : fréquence cardiaque en `bpm`,
pression artérielle en `mmHg`, hémoglobine en `g/L`, glycémie en `mmol/L`, température
en `°C`, masse en `kg`. Le rendu des unités passe par le registre `src/lib/units.ts`
(`CLINICAL_UNITS`, `formatMeasurement`, `parseMeasurement`) : symboles internationaux
invariants, séparateur décimal suivant la langue de l'interface (`Intl.NumberFormat`),
espace fine insécable entre la valeur et le symbole. Les moteurs ECG, auscultation et
calculateurs conservent leurs unités internes d'origine (modules verrouillés).

## Version du contenu

La version du contenu médical (`v2026.10-Mada`) est indépendante de la version de
l'application : elle est incrémentée à chaque cycle de relecture documenté, et affichée
dans le pied de la page « À propos » ainsi que sur les pages de gouvernance.
