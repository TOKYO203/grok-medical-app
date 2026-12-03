# Examen clinique V2 — méthode, systèmes, checklists ECOS

> Décision : transformer le module « Examen clinique » (10 leçons de neurologie,
> lecture + QCM) en un parcours complet « savoir mener un examen clinique ».
> Source éditoriale principale : **Talley & O'Connor, Examen clinique et
> sémiologie : l'essentiel, Elsevier Masson, 2017** (376 pages extraites pour
> analyse), complétée par les recommandations OMS.

## 1. Diagnostic de l'existant

| Constat | Conséquence pour l'étudiant |
|---|---|
| Une seule spécialité (NEURO, 10 leçons) | Aucun parcours pour le cœur, le poumon ou l'abdomen |
| Aucune méthode générale | L'étudiant ne sait pas installer, consentir, mesurer les constantes, rédiger |
| Lecture + QCM seulement | Aucun entraînement au geste, aucune checklist, aucun format ECOS |
| Aucune source affichée | Crédibilité faible, impossible de vérifier une affirmation |
| Progression par leçon, pas par système | Impossible de voir « où j'en suis » dans un appareil |

Le livre est un manuel de **méthode et de stations pratiques** : il ne fallait
pas seulement en tirer des signes, mais la structure d'un examen réussi.

## 2. Ce qui a été livré

### 2.1 Parcours « La méthode » (gratuit, 5 leçons)

1. **L'entretien qui fait le diagnostic** — question ouverte, HDM en 7 points,
   terrain, drapeaux rouges, clôture par reformulation.
2. **Installer l'examen** — consentement, hygiène des mains (40 s savon /
   20 s friction), pudeur, positions, dispositifs.
3. **Les constantes vitales bien mesurées** — pouls, PA aux deux bras,
   Korotkoff, FR sans l'annoncer, température, SpO2, erreurs de mesure.
4. **L'examen général en 60 secondes** — inspection de la tête aux pieds,
   signes périphériques, description d'une masse, IMC/tour de taille.
5. **Rédiger et présenter** — SO/HDM/AP/MDV/AF/RDS/EP, synthèse, présentation
   orale en 90 s, négatifs pertinents.

### 2.2 Systèmes

| Système | Leçons | Dont station ECOS | Statut |
|---|---|---|---|
| Neurologie | 10 (conservées) | Examen final noté | existant, conservé |
| Cardiovasculaire | 5 | `cardio-05` | nouveau |
| Respiratoire | 4 | `respi-04` | nouveau |
| Abdominal | 4 | `abdo-04` | nouveau |
| **Total** | **28** | 4 stations | |

Chaque leçon de système suit la même trame : objectifs → séquence geste par
geste → tableau de lecture → pièges → checklist → points clés → quiz → sources.
Les stations ECOS ajoutent une grille de 16 à 18 gestes avec **gestes
critiques**, une synthèse orale type et les oublis éliminatoires.

### 2.3 UX / technique

- Accueil : progression d'ensemble, carte « méthode », cartes système avec
  progression, mode d'emploi en 3 temps, mention des sources et de la relecture.
- Page système : objectif, progression, leçons verrouillées/déverrouillées,
  badge gratuit/premium/ECOS, bouton « tout déverrouiller » (démo).
- Lecteur : objectifs, blocs, **checklist interactive** (compteur, gestes
  critiques manquants, reset), erreurs fréquentes, points clés, quiz, sources,
  lien vers la leçon suivante.
- Tableaux à défilement horizontal sur mobile (`min-w-[34rem]`), pas de
  débordement de page.
- Catalogue typé multi-systèmes, validation runtime des JSON renforcée
  (checklist, sources, `kind`, index de bonne réponse).
- Frontière free/premium conservée : les 9 leçons gratuites sont des actifs
  publics ; les 19 autres restent dans `private/content/examen-clinique/` et
  passent par le garde `/content/$type/$file`.

## 3. Sources, droit et relecture

- Les textes sont **originaux** : le livre sert de référence de méthode et de
  vérification, jamais de copie. Les citations bibliographiques sont en pied de
  leçon (chapitre et pages).
- Aucune posologie chiffrée. Les cas ECOS sont des mises en situation
  génériques, sans données patient réelles.
- `reviewStatus` implicite : **relecture médicale en cours**. La mention est
  affichée sur l'accueil du module et chaque leçon porte un avertissement
  « contenu pédagogique, technique supervisée ».
- Le fichier extrait du livre (`.tools/book/`) et les scripts de QA ne sont pas
  versionnés (`.tools/` ajouté au `.gitignore`).

## 4. Vérifications

| Contrôle | Résultat |
|---|---|
| `npm run typecheck` | ✅ |
| `npm run content:check` | ✅ 346 fichiers, 0 erreur |
| Test dédié `scripts/examen-clinique-content.test.mjs` | ✅ 2 tests (structure, free/premium, numérotation) |
| Rendu navigateur desktop | ✅ hub, méthode, leçon, checklist, locked premium |
| Rendu navigateur mobile 390×844 | ✅ pas de débordement horizontal |
| Console | ⚠️ 503 pré-existants des catalogues protégés sans licence de dev ; le 503 de `cardio-05.json` affiche correctement le bandeau Premium |

## 5. Roadmap — systèmes restants

Le livre couvre aussi : ORL (yeux/oreilles/nez/gorge), thyroïde et endocrinien,
seins, articulations, peau, patient âgé, urgence. Ils peuvent être ajoutés avec
le même contrat (`System` + `LessonMeta` + JSON + checklist + station ECOS) sans
toucher au reste du module.

Ordre recommandé : **ORL** (3 leçons), **appareil locomoteur** (4), **peau** (2),
**endocrinien/thyroïde** (2), **patient âgé** (2), **urgence** (2), **seins** (1).
