# Couverture pédagogique du programme national 2025

> Document généré par `scripts/programme-coverage.mjs` à partir du référentiel officiel,
> du manifeste des fiches de nosographie et des thèmes de diagnostic. Ne pas éditer à la main :
> relancer `node scripts/programme-coverage.mjs` (ou le test `scripts/programme-coverage.test.mjs`).

Référentiel : **Concours National d'Internat Qualifiant** — Madagascar, 2025 (Université d'Antananarivo — Faculté de Médecine).

## Synthèse mesurée

| Indicateur | Valeur |
|---|---|
| Items du programme | **236** |
| Items avec fiche de nosographie disponible | 236 (100 %) |
| Items avec thème de diagnostic / cas disponible | 40 (16.9 %) |
| Items avec fiche **et** thème | 40 (16.9 %) |
| Items sans **aucun** contenu | 0 (0 %) |

Détail des catégories : les deux 40 · fiche seule 196 · thème seul 0 · aucun 0.

## Priorités du programme (6 fiches AGENTS.md)

| Item | Fiche | Thème / cas | Couverture |
|---|---|---|---|
| Tuberculose (`tuberculose`) | tuberculose | — | fiche-only |
| VIH (`vih`) | vih | — | fiche-only |
| État de choc (`etat-de-choc`) | etat-de-choc | — | fiche-only |
| Éclampsie / pré-éclampsie (`eclampsie`) | eclampsie | — | fiche-only |
| Polytraumatisme (`polytraumatisme`) | polytraumatisme | — | fiche-only |
| Hémorragies de la délivrance (`hemorragies-delivrance`) | hemorragies-delivrance | — | fiche-only |

## Couverture par section

| Section | Items | Les deux | Fiche seule | Thème seul | Aucun |
|---|---:|---:|---:|---:|---:|
| Sémiologie | 41 | 40 | 1 | 0 | 0 |
| Médecine | 134 | 0 | 134 | 0 | 0 |
| Chirurgie spécialisée | 61 | 0 | 61 | 0 | 0 |

## Couverture par spécialité

| Spécialité | Items | Les deux | Fiche seule | Thème seul | Aucun |
|---|---:|---:|---:|---:|---:|
| Gynécologie-Obstétrique | 28 | 6 | 22 | 0 | 0 |
| Cardiologie | 19 | 4 | 15 | 0 | 0 |
| Infectiologie | 19 | 3 | 16 | 0 | 0 |
| Hématologie | 18 | 2 | 16 | 0 | 0 |
| Gastro-entérologie | 13 | 6 | 7 | 0 | 0 |
| Dermatologie | 12 | 1 | 11 | 0 | 0 |
| Pneumologie | 12 | 5 | 7 | 0 | 0 |
| Endocrinologie | 11 | 3 | 8 | 0 | 0 |
| Pédiatrie | 11 | 0 | 11 | 0 | 0 |
| Néphrologie | 8 | 3 | 5 | 0 | 0 |
| Orthopédie | 8 | 0 | 8 | 0 | 0 |
| Urologie | 8 | 1 | 7 | 0 | 0 |
| Chirurgie viscérale | 7 | 0 | 7 | 0 | 0 |
| Neurologie | 7 | 0 | 7 | 0 | 0 |
| ORL | 7 | 3 | 4 | 0 | 0 |
| Métabolisme | 6 | 0 | 6 | 0 | 0 |
| Psychiatrie | 6 | 0 | 6 | 0 | 0 |
| Stomatologie | 6 | 1 | 5 | 0 | 0 |
| Ophtalmologie | 5 | 1 | 4 | 0 | 0 |
| Chirurgie vasculaire | 4 | 0 | 4 | 0 | 0 |
| Neurochirurgie | 4 | 0 | 4 | 0 | 0 |
| Rhumatologie | 4 | 1 | 3 | 0 | 0 |
| Orthopédie pédiatrique | 3 | 0 | 3 | 0 | 0 |
| Chirurgie de la main | 2 | 0 | 2 | 0 | 0 |
| Chirurgie thoracique | 2 | 0 | 2 | 0 | 0 |
| Urgences | 2 | 0 | 2 | 0 | 0 |
| Chirurgie pédiatrique | 1 | 0 | 1 | 0 | 0 |
| Chirurgie plastique | 1 | 0 | 1 | 0 | 0 |
| Médecine physique | 1 | 0 | 1 | 0 | 0 |
| Réanimation | 1 | 0 | 1 | 0 | 0 |

## Items sans aucun contenu (0)

Aucun : tous les items du référentiel ont au moins une fiche ou un thème.

## Références orphelines

- Fiches dont `programmeId` n'est pas un item du référentiel 2025 : 0
- Thèmes dont `programmeItemId` n'est pas un item du référentiel 2025 : 0

## Méthode

- Un item est « couvert par une fiche » si une entrée de `pathologies/_index.json` porte `programmeId` = id de l'item et `status: "available"`.
- Un item est « couvert par un thème » si une entrée de `diagnostic-topics.json` porte `programmeItemId` = id de l'item et `status: "available"` ; les thèmes dont `programmeItemId` vaut `null` sont comptés comme orphelins uniquement s'ils sont rattachés à un id inconnu.
- Ce document mesure la **disponibilité** pédagogique (existence d'une fiche ou d'un thème) ; il ne dit rien de la validation clinique : toutes les fiches restent `pending-medical-review` tant qu'un médecin n'a pas signé (voir `docs/CLINICAL-REVIEW-PACK.md`).
