# Le Livre des Signes & Syndromes — spécification du module

> Statut : livré (2026-12-03). Contenu médical : 110 fiches existantes, relecture
> médicale toujours en cours (`reviewStatus: pending-medical-review`).

## 1. Le problème

Le module « Signes & Syndromes » ne proposait qu'un QCM linéaire : cas →
déduction → triade. Impossible d'y **apprendre** quelque chose :

- aucun sommaire, aucun regroupement par appareil ;
- aucun accès direct à une fiche (on subissait l'ordre du catalogue) ;
- aucun index « j'ai vu ce signe, qu'est-ce que ça peut être ? » ;
- aucune image, alors que la sémiologie est d'abord visuelle ;
- aucune trace de ce qui a été lu, compris ou à revoir.

## 2. Ce qui a été livré

### 2.1 Le livre (mode Lecture)

- **Couverture** : progression d'ensemble, fiche du jour déterministe, statistiques.
- **Sommaire** : 14 chapitres (`src/content/data/signes/chapters.json`), chaque
  fiche dans un chapitre et un seul ; progression de maîtrise par chapitre.
- **Fiche** : catégorie, chapitre, signes numérotés, cas clinique, explication,
  **pépite**, drapeaux rouges éventuels, sources datées, illustrations créditées,
  avertissement pédagogique. Actions : s'entraîner, mettre « à revoir », fiche
  suivante.
- **Recherche** plein texte sur la maladie, les signes, le cas et l'explication.
- **Index des signes** : tous les libellés distincts, groupés par lettre,
  filtrables ; un signe ouvre la liste des fiches qui le portent.
- **Ma collection** : XP, niveau, série, taux de réussite et six badges locaux.

### 2.2 L'entraînement (mode Exercice)

- Deck **tout le livre** ou **par chapitre**, bouton « Mélanger » (même deck,
  ordre différent : on ne peut pas éviter une carte).
- Raisonnement inversé conservé : cas → déduction → révélation.
- Indice facultatif, réponse au clavier (1-9), révélation avec illustration,
  explication et pépite.
- Bilan de fin de deck (réponses, réussite, meilleure série) et rejeu.

### 2.3 Progression locale

`src/lib/signes/progress.ts` — localStorage `signes-book-v1` :
`seen`, `mastered`, `attempts`, `correct`, `streak`, `bestStreak`, `xp`,
`bookmarks`, `lastPlayedOn`.

- Une réponse juste marque la fiche maîtrisée ; une mauvaise casse la série.
- XP : 10 points + bonus de série plafonné (`min(série, 5) × 2`) ; 2 points par
  tentative ratée.
- `useSyncExternalStore` : le premier rendu (serveur et client) vaut `EMPTY`,
  la lecture du stockage se fait au premier abonnement → pas de mismatch.

### 2.4 Illustrations

14 images, 11 fiches (cirrhose, acromégalie, endocardite, Koplik, Marfan,
pancréatite, CREST, goutte, Raynaud, Kawasaki). Sources et licences :
`public/imagerie/signes/credits.json` + `CREDITS.md`.

Règles appliquées :

1. licence **CC0, domaine public ou CC BY** uniquement — ni NC, ni ND, ni SA ;
2. auteur, licence et lien Commons affichés sous chaque image et dans le
   lecteur agrandi ;
3. aucune image de patient identifiable : cadrages sur mains, abdomen, bouche,
   doigts ou clichés radiographiques ; l'ictère est recadré sur l'œil et le
   bracelet d'hospitalisation de la photo de tophus a été flouté ;
4. légende factuelle, sans diagnostic définitif ;
5. `scripts/fetch-signe-images.mjs` est reproductible (liste blanche de
   licences, idempotent), mais n'est pas exécuté par la CI.

### 2.5 Contenu des fiches

Champs additifs, rétrocompatibles : `images[]` (src, alt, caption, credit),
`pearl`. Les 11 fiches concernées ont été enrichies sans changer leurs signes
ni leurs options. Les faits des pépites sont des reformulations de
l'explication existante, jamais une donnée nouvelle non sourcée.

## 3. Architecture

| Fichier | Rôle |
|---|---|
| `src/core/signes/types.ts` | types `SigneItem`, `SigneImage`, crédits |
| `src/lib/signes/book.ts` | sommaire, ordre éditorial, index des signes, recherche, fiche du jour |
| `src/lib/signes/progress.ts` | progression locale, badges, XP (fonctions pures testées) |
| `src/lib/signes/catalog.ts` | chargement premium (inchangé, validation `images` ajoutée) |
| `src/components/signes/signe-book.tsx` | accueil, chapitre, index |
| `src/components/signes/signe-fiche.tsx` | fiche lisible |
| `src/components/signes/signe-view.tsx` | carte d'entraînement |
| `src/components/signes/signe-training.tsx` | deck, filtres, bilan |
| `src/components/signes/signe-image.tsx` | figure + crédit + agrandissement |
| `src/routes/signes.tsx` | orchestration, deep links `?mode=&chapitre=&fiche=&signe=&vue=index` |

Le contenu reste **hors du bundle** : aucune fiche importée, tout passe par
`/content/signes/_catalog.json` avec le jeton de contenu.

## 4. Garde-fous

- `scripts/signes-book.test.mjs` : sommaire complet et sans doublon, images
  présentes, créditées, licences autorisées, pas d'orpheline, poids < 700 Kio.
- `scripts/signes-counter.test.mjs` : total dérivé du deck, pas de constante,
  pas de troncature, deck complet.
- `src/lib/signes/progress.test.ts` : XP, série, compteurs, badges, niveaux.
- `npm run content:check` : 346 fichiers, 0 erreur.

## 5. Reste à faire

- Relecture médicale des 110 fiches (`reviewedBy` absent) — les images et
  pépites n'y changent rien.
- Illustrations pour les 99 autres fiches : les sources ouvertes manquent pour
  beaucoup de signes ; ne jamais forcer une image non pertinente ou non libre.
- Traduction du sommaire (FR seulement aujourd'hui, comme le reste du contenu).
