# Cahier des charges — standard des fiches médicales (pathologies)

Ce document est LE cahier des charges demandé par la consigne « contenu » d'AGENTS.md.
Toute fiche enrichie ou créée le suit intégralement. Fiche de référence en production :
`private/content/pathologies/paludisme.json` (commits 63dfe32 + 9d99bbb, 2026-11-21).

## 1. Plan standard de la fiche

| Bloc | Contenu exigé |
|---|---|
| En-tête | Intitulé exact de l'item (numéro référentiel + spécialité), objectif, statut de revue, `disclaimer`, `dosagePolicy` |
| Drapeaux rouges | `redFlags[]` machine-lisible (signe + conduite immédiate), affichés EN PREMIER |
| Introduction | « Se définit par… » en une phrase ; épidémiologie (fréquence, terrain, fait malgache chiffré ou concret) ; intérêt diagnostique, thérapeutique, pronostique, préventif (ne garder que ceux qui s'appliquent) ; annonce du plan en une phrase |
| I. Généralités | Étiologie et facteurs de risque intrinsèques/extrinsèques (si infectieuse : agent, réservoir, transmission, vecteur) ; physiopathologie utile ; anatomo-pathologie en une ligne si la maladie s'y prête, sinon rubrique supprimée |
| II. Diagnostic | Positif : « Évoqué devant… » (terrain, circonstances, signes, examen) puis « Confirmé par… » (examen de référence + limite) ; formes cliniques ; différentiel (2 à 4 diagnostics avec l'argument qui tranche, coexistence possible) ; gravité avec « Urgence si… » et critères officiels ; terrain à risque présenté comme facteur aggravant, pas comme critère de gravité |
| III. Évolution, complications, pronostic | Évolution naturelle et sous traitement ; complications précoces/tardives ; mortalité (chiffre sourcé ou fourchette nette), séquelles, récidives |
| IV. Traitement | Buts ; moyens (général, symptomatique, étiologique, avec surveillance des effets indésirables) ; indications (cas typique, formes graves, formes particulières) ; surveillance clinique, paraclinique, tolérance, efficacité, observance |
| V. Prévention et contexte Madagascar | Prévention primaire, secondaire, tertiaire ; dépistage et éducation sanitaire ; réalité malgache (disponible en périphérie, traitement de pré-transfert puis référence) |
| Conclusion | Trois phrases : résumé, hantise (urgence à ne pas manquer, complication majeure, observance), ouverture (prévention, dépistage, vaccin, nouveau traitement) |
| En fin de fiche | Flashcards (>= 10, une info par carte), mindmap (standard qualité), sources racine (DOI ou URL + `verifiedAt`) |

### 1 bis. Forme éditoriale — retour du 2026-12-04

- **Deux mots-clés en tête** : `keywords[]` à la racine, avec 「Se définit par…」 et 「Urgence si…」. Ils sont rendus en cartes avant les drapeaux rouges, puis repris en encadrés dans le corps.
- **Texte concis** : une idée par puce, paragraphes de 1 à 2 phrases, tableaux pour les comparaisons. Le plan sert de squelette, pas de prétexte à un texte continu.
- **Sources par section** : chaque section porte `sources[]` (identifiants racine) pour que le lecteur voie la référence au bon endroit ; les sources complètes restent en pied de fiche.
- **Images utiles** : schéma original ou image CC0/CC BY/domaine public quand elle apporte une information (mécanisme, séquence, anatomie). Pas de photo de patient identifiable, pas d'image décorative. Crédit et licence obligatoires.

## 2. Portée internationale (règle structurante)

- Le produit s'adresse à des étudiants du monde entier : le cœur clinique repose sur les recommandations internationales (OMS, guidelines de référence).
- Tout protocole propre à un pays vit EXCLUSIVEMENT dans `localAdaptations[]` (racine) et/ou un callout étiqueté « Adaptation locale — Pays », avec sa source datée.
- Un protocole national n'est jamais présenté comme norme universelle, et l'inverse non plus.

## 3. Articulation du JSON (schemaVersion 1 — ne pas incrémenter sans décision)

```jsonc
{
  "schemaVersion": 1, "kind": "pathology", "slug": "...", "title": "...", "subtitle": "...",
  "objective": "ce que l'étudiant doit savoir faire", "language": "fr",
  "updatedAt": "YYYY-MM-DD", "reviewStatus": "pending-medical-review",
  "curriculum": { "collection": "...", "chapterNumber": n, "specialty": "...", "referential": { "programme": "madagascar-2025", ... } },
  "related": { "deckIds": [], "caseIds": [] },
  "editorial": { "reviewStatus": "pending-medical-review", "reviewedBy": null, "verificationNotes": [/* datées */], "qcChecklist": [/* >= 1 */] },

  "disclaimer": "Support pédagogique. Ne remplace ni un avis médical ni les protocoles locaux.",
  "dosagePolicy": "Molécules citées sans posologies : se référer aux protocoles locaux et au contexte du patient.",

  "keywords": [ { "label": "Se définit par…", "text": "..." }, { "label": "Urgence si…", "text": "..." } ],
  "redFlags": [ { "sign": "...", "action": "conduite immédiate" } ],
  "localAdaptations": [ { "country": "...", "programme": "...", "note": "...", "sourceId": "SRC-..." } ],

  "sections": [ { "id": "...", "title": "...", "sources": [ { "id": "SRC-...", "title": "...", "year": 2026, "url": "https://..." } ], "blocks": [ { "type": "paragraph | list | callout | table | image", ... } ] } ],
  "flashcards": [ { "id": "fc-..", "front": "...", "back": "...", "tags": [] } ],
  "mindmap": { "root": { "id": "root", "label": "...", "detail": "..." }, "branches": [ { "id": "...", "label": "...", "detail": "...", "children": [ { "id": "...", "label": "...", "leaves": [ { "id": "...", "label": "..." } ] } ] } ] },
  "mnemonics": [],
  "sources": [ { "id": "SRC-...", "title": "...", "citation": "...", "organization": "...", "year": 2026, "url": "https://...", "doi": "10.... (optionnel)", "verifiedAt": "YYYY-MM-DD", "usedFor": ["..."], "note": "..." } ],
  "specialty": "..."
}
```

## 4. Les 9 gates qualité

1. Une puce = un fait, et un seul : une liste-item qui contient deux informations est scindée.
2. Chaque affirmation clinique rattachée à une source racine datée (guide international OMS ou autre ; protocole national pour les encadrés).
3. Posologies JAMAIS chiffrées (mg, µg, UI, mg/kg interdits) : molécules + voies, renvoi au protocole national.
4. Numérotation : l'Introduction et la Conclusion ne sont pas numérotées ; les cinq parties I à V portent leur numéro dans le titre (le rendu ne le duplique pas). Le reste de la numérotation est généré au rendu.
5. Sources UNIQUEMENT au niveau racine.
6. Chaque « mot discriminant » provient du référentiel ou de la recommandation citée, jamais inventé.
7. Mindmap conforme : branches = actions d'examen (diagnostiquer, évaluer la gravité, traiter, prévenir...), branche sécurité obligatoire, feuilles courtes.
8. `reviewStatus: "pending-medical-review"` tant qu'aucun médecin n'a signé (réed/fully_reviewed exigent `reviewedBy` + preuve).
9. Cœur universel + `localAdaptations[]` : un protocole national n'apparaît jamais dans le corps principal.

## 5. Checklist de sortie de session (par fiche)

- [ ] Fichier parse en JSON valide ; toutes les chaînes en Unicode NFC.
- [ ] Les mots-clés « se définit par » (Introduction) et « urgence si » (gravité) sont présents et explicites, dans `keywords[]` et en encadrés.
- [ ] Chaque section porte `sources[]` avec des identifiants racine résolus et des URL HTTPS.
- [ ] Les images éventuelles ont un texte alternatif, un crédit et une licence ; aucune photo de patient identifiable.
- [ ] Identifiants uniques (sections, sources, flashcards, mindmap) ; flashcards >= 10.
- [ ] Au moins un callout `urgence` ; tons limités à la palette (`urgence/prudence/reflexe/retenir/memo`).
- [ ] URL toutes en HTTPS ; DOI valides ; `verifiedAt` daté sur chaque source.
- [ ] `npm test` et `npm run content:check` au vert.
- [ ] 1 commit = 1 fiche sur `main` ; ligne ajoutée dans `docs/DECISIONS.md`.
- [ ] Fiche marquée `pending-medical-review` (validation humaine = étape séparée, jamais simulée).
