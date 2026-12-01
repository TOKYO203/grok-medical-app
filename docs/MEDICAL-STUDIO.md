# Medical Studio — ce qui a été créé et comment l'utiliser

## 1. Pourquoi ce socle, et pas 14 plugins

Le cahier des charges décrit 14 rôles. Dans DSH, un **plugin** est un paquet de
code (Host/Client, outils, slots, services). La plupart des rôles décrits sont
des **presets d'agents**, des skills ou des prompts. Créer 14 bundles séparés
aurait multiplié la maintenance sans améliorer le travail.

Le socle livré suit donc la règle inverse : **un seul bundle**, huit presets
légers, huit outils, un guard de sécurité. Les rôles PM, Business, Git, Release
et Dev sont des presets, pas des plugins supplémentaires.

## 2. Ce qui est installé

`@local/dsh-medical-studio@0.3.0`, dans le profil DSH Desktop, sans dépendance
externe. La 0.3.0 ajoute le schéma `signes` au validateur (le schéma est choisi
par le chemin de la fiche, jamais par sa forme) et la cible de délégation `dev`.

| Preset | Identifiant | Rôle | Écriture |
|---|---|---|---|
| Hub médical | `medical-hub` | Inventaire, routage, délégation bornée | Aucune |
| Atelier contenu | `medical-content` | Rédige une fiche JSON | `private/content/**/*.json` uniquement |
| QA médicale | `medical-qa` | Audit et gate de publication | Aucune |
| Projet médical | `medical-pm` | Backlog, priorisation, état réel | Aucune |
| Business médical | `medical-business` | Marché, prix, coûts, scénarios | Aucune |
| Git médical | `medical-git` | Revue de diffs, commits, secrets | Aucune |
| Release médicale | `medical-release` | Checklist de release et rollback | Aucune |
| Grok Medical Dev | `medical-dev` | Code, tests et typecheck fixe | `src/` et `tests/`, chemins protégés exclus |

## 3. Les huit outils

| Outil | Ce qu'il fait | Écrit-il ? |
|---|---|---|
| `medical_content_inventory` | Compte les fiches, statuts, sources manquantes, publiées sans relecteur | Non (audit seul) |
| `medical_content_validate` | Valide une fiche contre le standard et le scan sécurité | Non (audit seul) |
| `medical_apply_fiche` | Écrit une fiche ; force `reviewStatus: pending-medical-review` et `reviewedBy: null` | Oui, fiches JSON uniquement |
| `medical_publish_gate` | PASS seulement si schéma + sécurité + revue humaine **signée** + hash identique | Non (audit seul) |
| `medical_security_scan` | Secrets, code dangereux, injection, sources interdites, dosages | Non (audit seul) |
| `medical_delegate` | Le Hub délègue à `medical-content`, `medical-qa` ou `medical-dev` | Non ; l'enfant agit sous son propre guard |
| `medical_dev_run` | Dev : lance uniquement le typecheck fixe (`routes:generate` + `tsc`), via sandbox, sans npm ni shell | Oui, uniquement les effets du typecheck |
| `medical_audit_read` | Relit les derniers enregistrements d'audit | Non |

Le journal `.dsh-medical-audit/audit.jsonl` contient le hash du fichier, le
verdict, les compteurs et les codes de findings. **Aucun contenu de fiche, aucun
secret.**

## 4. Architecture de sécurité

```text
Preset (persona + guard + outils)
        │
        ├── guard : liste blanche d'outils, racine du dépôt,
        │           écriture limitée à private/content/**/*.json,
        │           refus des secrets, fetch HTTPS allow-listé
        │
        ├── outils médicaux : lecture / validation / gate / scan / audit
        │
        └── journal d'audit : hash-only, rotation 5 Mio
```

Contrôles appliqués :

- **Moindre privilège** : chaque preset a une liste blanche ; `bash`, terminaux,
  `workflow`, `plugin_manager`, schedules et outils inconnus sont refusés.
- **Confinement** : lectures dans le dépôt ; recherches limitées à `docs`,
  `private/content`, `scripts` pour les presets médicaux, et à `src`, `scripts`,
  `tests`, `server`, `docs` pour Dev. Les écritures de fiches passent uniquement
  par `medical_apply_fiche` ; Dev écrit uniquement dans `src/` et `tests/`,
  extensions limitées, chemins protégés refusés.
- **Anti-traversée** : `path.resolve`, `path.relative`, `lstat`/`realpath`,
  refus des symlinks et des parents inexistants.
- **Anti-secrets** : `.env*`, clés privées, `id_rsa`, `.ssh`, `.aws`, `.azure`,
  `.gnupg`, `.git` refusés avant lecture. Dev ne lit pas `private/`,
  `.dsh-medical-audit` ni `.dsh-medical-reviews`.
- **Réseau** : `web_fetch` HTTPS uniquement, hôte allow-listé, pas d'IP, pas de
  localhost, pas d'identifiants dans l'URL, port 443 seulement. Dev n'a pas de
  web.
- **Publication** : le gate exige un statut publié, un `reviewedBy` humain **et**
  un enregistrement de revue signé Ed25519 dont le hash SHA-256 correspond à la
  fiche. Le preset Contenu ne peut ni signer ni écrire cet enregistrement.
- **Délégation** : cible fixe `content`/`qa`/`dev`, profondeur 1, tâche ≤ 4 000
  caractères, 3 enfants actifs maximum par session Hub, audit par hash. Une tâche
  Dev exige en plus des critères d'acceptation vérifiables ; le Hub n'a **pas**
  `subagent`/`subagent_fork`, `medical_delegate` est le seul chemin de création.
- **Dev** : aucun shell, `npm test`/`node --test` interdits. Seul
  `medical_dev_run typecheck` est autorisé, avec argv fixe, `sandbox.confine`,
  environnement nettoyé, timeout, sortie bornée et redaction. Le runner refuse
  un sandbox absent ou partiel.
- **Audit** : chaque validation, gate, scan, apply, délégation et typecheck écrit
  un enregistrement JSONL borné et redacté.

## 5. Le parcours contenu

1. **Hub médical** : `medical_content_inventory`, choix de la fiche prioritaire.
2. **Atelier contenu** : lecture du standard, `medical_apply_fiche` pour écrire
   une seule fiche (revue forcée à pending), `medical_content_validate` puis
   `medical_security_scan`.
3. **Humain** : `node scripts/medical-review.mjs --file ... --reviewer ...`
   met à jour les champs de revue et signe l'enregistrement externe.
4. **QA médicale** : audit indépendant, `medical_publish_gate` (revue signée +
   hash).
5. **Humain** : `npm run content:check` et `npm test`.
6. **Release** : checklist, rollback, aucune publication automatique.

Le Hub peut déléguer à l'Atelier, au QA ou au Dev avec `medical_delegate`.
L'enfant est créé avec le preset cible et son guard ; le Hub reste en lecture
seule. Une délégation Dev ne commit rien et ne lance aucun test : elle propose
des diffs sous `src/` et `tests/`, que la QA relit ensuite en lecture seule.

## 6. État réel du corpus

Le premier scan, limité aux 20 premiers fichiers, avait trouvé 4 signaux :

- `asthme.json` : trois dosages chiffrés (prednisolone 40–50 mg, magnésium 2 g).
  **Corrigés** : molécules et voies conservées, dose et durée renvoyées au
  protocole local.
- `ascite.json` : citation « EM Consulte (Elsevier Masson) ». La règle interdit
  la **reproduction** des manuels, pas forcément leur citation. Le scan classe
  désormais Elsevier en **avertissement** avec la mention « vérifier qu'aucun
  texte/image n'est reproduit » ; le blocage automatique reste pour Radiopaedia,
  UWorld, Amboss et les URL placeholder.

Le scan complet du corpus est plus large : **255 valeurs de type dose**
(erreur) et **94 avertissements** — 69 seuils biologiques probables et 25
citations commerciales. Je ne les ai pas réécrits en masse : modifier 255 fiches
ou valeurs médicales sans relecture serait dangereux. Le gate bloque fiche par
fiche ; la dette reste visible et ne peut pas être publiée. Les prochaines
campagnes peuvent traiter les fiches par priorité (éclampsie, hémorragies de la
délivrance, état de choc, polytraumatisme, tuberculose, VIH).

### Constat du 2026-12-01

- `embolie-pulmonaire.json` : `PASS` (0 erreur, 0 avertissement) après ajout de
  `redFlags[]` et renommage de la branche de carte mentale « Classer la gravité ».
  Les drapeaux rouges sont désormais **rendus en tête de fiche** par `FicheView`.
- `preeclampsie.json` : déclarée `BLOCK` par la QA du 2026-12-01 parce que le
  validateur appliquait le schéma *pathologie* à une fiche `signes`. Corrigé côté
  outil (`validateSigne`), la fiche valide en `PASS`.
- **Anomalie ouverte** : `preeclampsie.json` vit dans `private/content/signes/`
  mais porte un contenu de fiche complète (`redFlags`, `callouts`, `flashcards`,
  `mindmap`, `localAdaptations`, `editorial`). L'écran « Signes & syndromes » ne
  lit que le quiz (`disease`, `signs`, `clinicalCase`, `options`) : tout le reste
  est du **contenu mort à l'écran**. Le sortir de cette ornière demande soit une
  vraie fiche `pathologies/` avec `sections[]` (rédaction médicale à faire, pas
  un reformatage), soit un rendu dédié — décision de contenu, pas de code.

## 7. Configuration

Les presets pointent `allowedRoot` et `workspaceRoot` vers :

```text
C:/Users/Admin/.gemini/antigravity/scratch/grok-medical-app
```

Si le dépôt change de chemin, mets à jour **les deux** dans
`cordis.patch.yml`, puis réinstalle le bundle. Le guard refuse d'activer si la
racine n'existe pas.

## 8. Limites

- Guard applicatif dans le processus DSH, pas un sandbox OS.
- Audit append-only par convention, non signé cryptographiquement.
- La clé privée de revue est hors dépôt mais lisible par un agent standard avec
  accès complet ; les presets médicaux ne peuvent pas la lire. Sauvegarde
  chiffrée obligatoire ; perte de clé = plus de nouvelle revue signée.
- `web_search` reste un canal résiduel ; `web_fetch` est fortement restreint.
- Le preset Git ne lance pas Git : il analyse les diffs/fichiers fournis.
- Business utilise une allow-list d'hôtes commerciaux ; à ajuster.
- Dev peut écrire du code et des tests mais **ne peut pas exécuter `npm test`** :
  un test écrit par Dev peut contenir du code arbitraire. Un humain ou la CI doit
  relire le diff avant de lancer les tests. Le typecheck est le seul runner.
- Le runner Dev exige un sandbox DSH `full` ; si le sandbox est absent ou
  partiel, il refuse de s'exécuter.
- La dette de 255 valeurs de type dose / 94 avertissements n'est pas corrigée
  en masse.

## 9. Vérifications

```sh
node --check dsh-plugins/medical-studio/index.js
node --check dsh-plugins/medical-studio/dev-runner.js
node --check dsh-plugins/medical-studio/guard.js
node --check dsh-plugins/medical-studio/lib/dev-run.mjs
node --check dsh-plugins/medical-studio/lib/reviews.mjs
node --check scripts/medical-review.mjs
node --test dsh-plugins/medical-studio/test/paths.test.mjs \
  dsh-plugins/medical-studio/test/guard.test.mjs \
  dsh-plugins/medical-studio/test/guard-dev.test.mjs \
  dsh-plugins/medical-studio/test/validate.test.mjs \
  dsh-plugins/medical-studio/test/security.test.mjs \
  dsh-plugins/medical-studio/test/reviews.test.mjs \
  dsh-plugins/medical-studio/test/gate.test.mjs \
  dsh-plugins/medical-studio/test/apply.test.mjs \
  dsh-plugins/medical-studio/test/hub.test.mjs \
  dsh-plugins/medical-studio/test/dev-run.test.mjs \
  dsh-plugins/medical-studio/test/manifest.test.mjs
```

Le gate ne remplace ni `npm run content:check`, ni `npm test`, ni la relecture
médicale humaine. `npm test` n'est jamais lancé par le preset Dev.
