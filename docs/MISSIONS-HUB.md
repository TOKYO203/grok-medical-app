# Missions persistantes du Hub médical

Système de pilotage ajouté au plugin `@local/dsh-medical-studio` (Mission 3).
Il permet au Hub de créer, persister, reprendre et rapporter des missions sans
recevoir de permission générale d'écriture.

## Architecture

| Couche | Fichier | Rôle |
|---|---|---|
| Modèle + stockage | `dsh-plugins/medical-studio/lib/missions.mjs` | schéma, transitions, tâches, délégations, reprise, rapport, écriture atomique |
| Outils | `dsh-plugins/medical-studio/lib/mission-tools.mjs` | 10 outils bornés enregistrés avec les outils médicaux |
| Guard | `dsh-plugins/medical-studio/lib/guard-core.mjs` | `HUB_TOOLS` : les 10 outils sont autorisés **uniquement** en mode `hub` |
| Preset | `dsh-plugins/medical-studio/cordis.patch.yml` + profil live | `medical-tools` déjà monté ; la persona cite les missions |

Aucun nouveau preset, aucun nouveau plugin, aucun élargissement de permission :
le Hub obtient des outils dédiés, jamais `write`, `edit`, `bash`, `pwsh` ou un terminal.

## Stockage

- Répertoire fixe : `<workspace>/.dsh-medical-audit/missions/` (ignoré par Git).
- Un fichier JSON par mission, `schemaVersion` versionné, validation du document au chargement.
- Écriture **atomique** : fichier temporaire + `fsync` + `rename`.
- Un `*.tmp-*` résiduel (interruption) est ignoré et signalé dans `warnings`.
- Un JSON corrompu n'est **jamais supprimé** : la mission est signalée `MISSION_CORRUPT`, les autres restent lisibles.
- Migration de schéma : sauvegarde `<id>.json.v<ancienne>.bak-<timestamp>` puis réécriture.
- Aucun secret, token ou donnée patient : identifiants, objectifs, résultats et preuves textuelles uniquement.
- Séparation stricte : le stockage des missions est distinct des fiches médicales.

## Modèle

Mission : `id`, `title`, `objective`, `description`, `acceptance[]`, `priority`,
`owner`, `status`, `requiresHumanValidation`, `humanValidation`, `tasks[]`,
`delegations[]`, `events[]`, `createdAt`, `updatedAt`, `revision`.

Statuts : `draft → planned → in_progress → blocked | review → completed`,
plus `cancelled`. Transitions contrôlées ; une mission bloquée ne peut être
terminée que par une dérogation `override: true` + note écrite, journalisée.

Tâche : `id`, `title`, `description`, `assignee`, `status`, `priority`,
`dependsOn[]`, `acceptance[]`, `result`, `evidence[]`, dates.
Statuts : `pending → assigned → in_progress → blocked | review → done`,
plus `cancelled`. Une tâche ne démarre pas si une dépendance est ouverte ;
elle ne passe pas à `done` sans `result` (et sans `evidence` si des critères
d'acceptation existent).

Délégation : `target` (content/qa/dev/pm/git/release routables par le Hub (pm/git/release en lecture seule) ;
pm/business/git/release enregistrables en conseil), `objective`, `acceptance`,
`childId`, `verdict` (PASS/PARTIAL/FAIL/BLOCKED), `summary`, `evidence[]`.
Trois délégations « planifiées » maximum par mission. Une délégation sans
`childId` n'est jamais considérée comme exécutée.

## Outils (Hub uniquement)

| Outil | Effet |
|---|---|
| `medical_mission_create` | créer une mission |
| `medical_mission_list` | lister + compteurs (`dashboard: true` pour le tableau de bord) |
| `medical_mission_get` | lire une mission (historique borné) |
| `medical_mission_update` | métadonnées autorisées |
| `medical_mission_transition` | changer le statut selon les règles |
| `medical_task_create` | ajouter une tâche |
| `medical_task_update` | statut, résultat, preuves, dépendances |
| `medical_mission_delegate` | planifier (`planned`) ou clôturer (`delegationId` + `childId` + verdict) une délégation |
| `medical_mission_resume` | reprise compacte (tâches actives, blocages, prochaines actions) |
| `medical_mission_report` | rapport consolidé + `<id>.report.md` |

## Quatre états distincts (jamais fusionnés)

1. **Tâche technique terminée** : `tasks[].status === done` avec résultat/preuves.
2. **Contrôle qualité réussi** : délégation `qa` clôturée avec `verdict: PASS`.
3. **Validation médicale humaine** : `humanValidation` — jamais modifiable par un agent.
4. **Publication autorisée** : toujours `false` côté Hub ; elle reste humaine.

Une mission `requiresHumanValidation` ne peut être complétée que par dérogation
explicite (`override` + note), tracée dans les événements ; l'approbation
clinique réelle se fait hors outils.

## Activation dans DSH Desktop

1. Les sources sont déjà en place (plugin lié au profil `desktop`).
2. Charger le nouveau guard + les nouveaux outils : redémarrer DSH Desktop (ou nouvelle session après rechargement du profil) — **la validation runtime exige une nouvelle session `medical-hub`**.
3. Vérifier que `medical_mission_create` apparaît dans les outils du Hub.

## Scénario de test réel (nouvelle session `medical-hub`)

1. Nouvelle tâche → preset **Hub médical** (session vierge).
2. « Crée la mission `m-demo-1` : objectif "vérifier la persistance des missions", priorité high, critère "une mission survit au redémarrage". »
3. « Passe-la en planned puis in_progress, ajoute la tâche "écrire le rapport", assigne-la à medical-dev. »
4. « Délègue l'audit à QA avec medical_delegate, puis enregistre le childId et le verdict réel avec medical_mission_delegate. »
5. Fermer DSH Desktop, rouvrir, **nouvelle** session Hub : « Reprends `m-demo-1` » → `medical_mission_resume` doit retrouver l'état.
6. « Génère le rapport de `m-demo-1` » → `medical_mission_report` ; vérifier `.dsh-medical-audit/missions/m-demo-1.report.md` et la distinction des quatre états.
7. Contrôles négatifs : `medical_mission_transition` direct `draft → completed` (refus), tâche `done` sans résultat (refus), délégation `pm` avec childId (refus).

## Règles de clôture et reprise

- Une mission ne peut passer à `completed` que si **toutes ses tâches** sont `done` ou `cancelled`
  (`MISSION_INCOMPLETE_TASKS`) et si **aucune délégation** ne reste `planned`
  (`MISSION_DELEGATION_PENDING_COMPLETION`).
- Une délégation planifiée se clôture avec `delegationId` + `childId` + `verdict` + `summary`
  (pas de doublon) ; une délégation sans résultat reçu reste `planned`.
- `medical_mission_resume` renvoie `readyTasks` (dépendances satisfaites), `activeTasks`,
  `blockers` et `nextActions` : de quoi lancer les tâches indépendantes en parallèle.
- `humanValidation` est normalisé à la lecture : `not-required` si la validation n’est pas
  requise, `pending` si elle l’est, `overridden` après dérogation. Une dérogation n’est
  jamais `approved` ; les documents legacy ne sont pas réécrits par une simple lecture.

## Contrats des agents délégables

| Cible | Preset | Mode | Périmètre | Écriture |
|---|---|---|---|---|
| `content` | medical-content | content | fiches JSON sous `private/content` | JSON uniquement via `medical_apply_fiche` |
| `qa` | medical-qa | review | audit lecture seule | aucune |
| `dev` | medical-dev | code | `src/` et `tests/` (hors ECG, auscultation, contenu, calculateurs) | code et tests |
| `pm` | medical-pm | readonly | backlog, priorisation, découpage | aucune |
| `git` | medical-git | git | `status`/`diff`/`log`/`checks`, proposition de commit/PR | aucune |
| `release` | medical-release | readonly | checklist, risques, rollback | aucune |
| `business` | medical-business | readonly | marché, prix, scénarios | aucune, **non routable** (conseil seulement) |

Chaque enfant reçoit un objectif borné, des critères d’acceptation et le contrat de
résultat JSON ; il hérite du guard de son preset et ne peut ni commit, ni push, ni
déployer, ni publier. Le Hub enregistre le `childId`, le verdict et les preuves
reçues ; une délégation sans `childId` reste `planned`.

## Skills autorisés (Hub uniquement)

Le Hub est le seul preset qui monte `tool-skill` et l’allow-list `HUB_SKILL_ALLOWLIST`
(isolation Cordis `isolate: { skills: true }`, provider borné à `.dsh/skills`).

| Skill | Usage typique | Agent pouvant l’exploiter |
|---|---|---|
| `soap-note-structurer` | structure de note SOAP | Hub (puis Atelier contenu pour la fiche) |
| `health-literacy-reviewer` | lisibilité patient | Hub, QA |
| `learning-objectives-designer` | objectifs pédagogiques | Hub, Atelier contenu |
| `mindmap` | carte Markmap (livrable Markdown) | Hub |
| `flashcard-generator` | cartes révision | Hub, Atelier contenu |
| `web-design-guidelines` | revue UI | Hub, Dev (via instruction de délégation) |
| `vercel-composition-patterns` | composition React | Hub, Dev (via instruction de délégation) |

Aucun script de skill n’est exécuté : le Hub n’a ni shell ni runner, et un skill ne
confère aucune permission supplémentaire.

## Limites connues

- Pas de validation croisée cryptographique des rapports : ils reflètent l'état
  déclaré par le Hub et les preuves qu'il cite ; la revue humaine reste requise.
- Les événements sont bornés à 500 par mission.
- La concurrence est limitée à 3 délégations planifiées par mission (en plus de
  la limite de 3 enfants du `medical_delegate`).
- Le rapport est un fichier Markdown dans le répertoire des missions ; il n'est
  pas un livrable Git et n'est pas publié.
