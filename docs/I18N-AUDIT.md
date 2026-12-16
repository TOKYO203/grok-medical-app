# Audit d'internationalisation (i18n) — état mesuré du 2026-12-15

> Document de pilotage généré à partir des deux tests reproductibles
> `scripts/i18n-parity.test.mjs` et `scripts/i18n-literals-audit.test.mjs`.
> Ne pas éditer les chiffres à la main : relancer les tests et mettre à jour.

## 1. Parité des catalogues (vérifiée par test)

- Catalogues : `src/i18n/messages/{fr,en,es,pt}.ts`.
- **350 clés dans chacune des 4 langues** ; mêmes ensembles de clés, aucune valeur
  vide (les messages paramétrés `(p) => …` sont comptés comme non vides), aucune
  clé orpheline. Le test `scripts/i18n-parity.test.mjs` échoue si une clé manque
  dans une langue, existe en trop, ou porte une valeur vide.
- Le français est la langue source (`fr`), repli par défaut dans `src/i18n/core`.
- Garde : le test vérifie aussi que moins de la moitié des valeurs anglaises sont
  identiques au français (détection d'un catalogue non traduit).

## 2. Stock de chaînes françaises codées en dur (mesure de pilotage)

Heuristique `scripts/i18n-literals-audit.test.mjs` : ligne `.tsx` (hors
imports/commentaires/`_dev`/`admin-*`) contenant au moins deux caractères
accentués, ou un accent associé à un mot-outil français. C'est une mesure de
pilotage (elle surestime parfois : libellés d'exemple, attributs décoratifs).

Mesure du 2026-12-15 sur `src/routes` + `src/components` : **1 541 lignes dans
124 fichiers**. Les 10 plus gros stocks :

| Fichier | Lignes FR en dur |
|---|---:|
| `src/routes/tarifs.tsx` | 80 |
| `src/components/premium-purchase-flow.tsx` | 55 |
| `src/routes/ecg.methode.tsx` | 48 |
| `src/routes/profil.tsx` | 47 |
| `src/routes/decouvrir.tsx` | 44 |
| `src/routes/institutionnel.tsx` | 42 |
| `src/routes/confidentialite.tsx` | 37 |
| `src/routes/examen-clinique.tsx` | 37 |
| `src/components/ecg/EcgMonitor.tsx` | 36 |
| `src/routes/donnees.tsx` | 36 |

Autres parcours d'apprentissage (extrait) : `cas.$caseId.tsx` 32, `parcours.tsx` 31,
`defi.tsx` 33, `index.tsx` 25, `cas.tsx` 24, `examen.tsx` 24, `mindmap-view.tsx` 24.

## 3. Périmètre et règles de remédiation

1. **Interface uniquement** : les libellés d'interface passent par `useI18n` ;
   le contenu médical des fiches (`private/content`) et les données de programme
   ne sont **pas** traduits dans ce chantier.
2. **Les 4 langues à chaque lot** : toute clé ajoutée dans `fr` l'est aussi dans
   `en` (anglais soigné), `es` et `pt` (cohérence terminologique médicale :
   « fiche » → sheet / ficha / ficha, « cas clinique » → clinical case /
   caso clínico / caso clínico, etc.). Le test de parité est bloquant.
3. **Modules verrouillés exclus** : ECG, auscultation, calculateurs
   (`src/routes/ecg.*`, `src/components/ecg/*`, `src/routes/auscultation.tsx`,
   `src/components/auscultation/*`, `src/routes/calculateurs.tsx`) ne sont pas
   modifiés dans ce chantier.
4. **Ordre de priorité** : parcours d'apprentissage d'abord — `examen-clinique.tsx`,
   `examen.tsx`, `cas.tsx`, `cas.$caseId.tsx`, `quiz-player.tsx`, `parcours.tsx`,
   `bibliotheque.tsx` — puis les écrans de confiance (tarifs, institutionnel,
   confidentialité, données) sur décision du fondateur.
5. **Mesure avant/après** : relancer `scripts/i18n-literals-audit.test.mjs` ; le
   compteur global ne doit pas augmenter et chaque écran traité doit voir son
   stock baisser jusqu'à 0 (hors exceptions documentées).

## 4. État d'avancement

| Lot | Écrans | Statut | Reste (lignes FR) |
|---|---|---|---|
| Audit + parité | catalogues 4 langues | fait (test PASS) | — |
| Lot 1 | `examen-clinique.tsx`, `examen.tsx` | à faire | 61 |
| Lot 2 | `cas.tsx`, `cas.$caseId.tsx` | à faire | 56 |
| Lot 3 | `parcours.tsx`, `bibliotheque.tsx`, `quiz-player.tsx` | à faire | 31 (parcours) ; bibliothèque et quiz à mesurer au moment du lot |
| Lot 4 | `profil.tsx` | à faire | 47 |
| Hors périmètre | tarifs, institutionnel, légal, ECG/auscultation/calculateurs | à arbitrer | — |
