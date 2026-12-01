# Sauvegarde et restauration — Grok Medical App / DSH Medical Studio

Dernière mise à jour : **2026-11-30**

- Dépôt privé de sauvegarde : `https://github.com/TOKYO203/grok-medical-app-backup`
- Dépôt public d'origine : `https://github.com/TOKYO203/grok-medical-app`
  (**ne jamais y pousser la sauvegarde privée**)
- Workspace local de référence : `__WORKSPACE__` (chemin absolu du dépôt sur
  la machine de sauvegarde)

## 1. Ce qui est sauvegardé

- L'historique Git et les checkpoints validés.
- Les plugins DSH `dsh-plugins/medical-studio` et
  `dsh-plugins/conversation-journal` (manifests, code, presets, tests, docs).
- L'export nettoyé du profil DSH dans `docs/dsh-profile/`.
- La documentation Medical Studio et la procédure de récupération.
- Les travaux préexistants non commités, sur une branche de sauvegarde
  distincte et clairement étiquetée.

## 2. Ce qui n'est pas sauvegardé

- `.env.local`, `.env`, tokens, clés API et credentials.
- `node_modules/`, `.vercel/`, caches et artefacts de build.
- `.dsh-medical-audit/`, `.dsh-medical-reviews/`, captures QA locales.
- La clé privée de revue médicale (hors dépôt, sauvegarde chiffrée séparée).
- La bibliothèque médicale locale et tout document médical original (PDF,
  scans, images patients) : elle reste strictement locale.
- Les sessions et transcripts DSH.

## 3. Clonage sur un nouvel ordinateur

Prérequis : Git, Node.js (la session de référence utilise `v26.13.1`), npm, et
DSH Desktop pour restaurer le profil.

Authentification recommandée (interactive, sans token dans un fichier) :

```powershell
gh auth login
```

ou SSH si une clé est configurée. **Ne jamais coller un token GitHub dans un
fichier du dépôt.**

```powershell
git clone https://github.com/TOKYO203/grok-medical-app-backup grok-medical-app
cd grok-medical-app
git fetch --all --tags
git branch -a
```

## 4. Branches et checkpoints

| Branche | Commit | Rôle |
|---|---|---|
| `main` | `d754828e` | base publique d'origine |
| `checkpoint/mission-foundation-2026-11-30` | `0eaa29f9` | socle Missions 01–10 validé |
| `checkpoint/mission-11-orchestrator-reference-2026-11-30` | `712f9d4b` | Mission 11 validée |
| `backup/workspace-2026-11-30` | `320c7359` → `98b88484` → ce commit | travaux préexistants + plugins + docs |

Vérifier les objets :

```powershell
git cat-file -t d754828e
git cat-file -t 0eaa29f9
git cat-file -t 712f9d4b
git log --oneline --decorate --all
git fsck --full
```

## 5. Installation des dépendances applicatives

```powershell
npm ci
```

Si le lockfile est désynchronisé ou absent :

```powershell
npm install
```

## 6. Restauration des plugins DSH

Les plugins sont versionnés dans le dépôt, sans `node_modules` :

- `dsh-plugins/medical-studio` (`@local/dsh-medical-studio@0.2.0`)
- `dsh-plugins/conversation-journal`
  (`@local/dsh-conversation-journal@0.1.0`)

Vérifications minimales :

```powershell
node --check dsh-plugins/medical-studio/index.js
node --check dsh-plugins/medical-studio/dev-runner.js
node --check dsh-plugins/medical-studio/guard.js
node --test dsh-plugins/medical-studio/test/paths.test.mjs dsh-plugins/medical-studio/test/guard.test.mjs dsh-plugins/medical-studio/test/guard-dev.test.mjs dsh-plugins/medical-studio/test/validate.test.mjs dsh-plugins/medical-studio/test/security.test.mjs dsh-plugins/medical-studio/test/reviews.test.mjs dsh-plugins/medical-studio/test/gate.test.mjs dsh-plugins/medical-studio/test/apply.test.mjs dsh-plugins/medical-studio/test/hub.test.mjs dsh-plugins/medical-studio/test/dev-run.test.mjs dsh-plugins/medical-studio/test/manifest.test.mjs
```

## 7. Restauration du profil DSH

Suivre `docs/dsh-profile/README.md` :

1. Copier `docs/dsh-profile` dans un **nouveau** dossier de profil.
2. Remplacer `__REPO_ROOT__` par le chemin absolu du dépôt.
3. Installer les dépendances du profil (pnpm embarqué par DSH).
4. Démarrer DSH avec ce profil et vérifier les presets.
5. Ne basculer le profil actif qu'après validation.

Ne jamais écraser le profil actif pendant la restauration.

## 8. Vérification des versions

Consulter `docs/dsh-profile/VERSIONS.md`, puis :

```powershell
node --version
npm --version
git --version
```

Vérifier aussi les `package.json` des deux plugins et l'onglet profils de DSH.

## 9. Archives locales de secours

| Archive | Taille | SHA-256 |
|---|---|---|
| `grok-medical-app-working-tree-2026-11-30.zip` | 180 996 216 octets | `b14a3f7d36933e0af0aded5e908f1e2874640bdb1911066b327ab5c4694a7b69` |
| `grok-medical-app-working-tree-2026-11-30-v2.zip` | 181 107 220 octets | `4b10c5a698f27d0340c1136e8d82be2492f4cd29b34fa26291a0b121488ba31f` |
| `grok-medical-app-working-tree-2026-11-30-v3.zip` | 181 163 584 octets | `686c0165bfdbab8bddba9e662154af331cb4fcaac494f8cf8e9b7f72707f00c0` |

V3 a été capturée pendant la rédaction finale : elle diffère de l'état final
uniquement par ce document. L'état de référence final est porté par les commits
Git de la branche de sauvegarde.

Emplacement local : `%TEMP%\dsh-uIgdze\grok-medical-app-backup-*\`. Ces archives
sont dans une zone temporaire : les copier vers un stockage durable.

Restauration d'une archive :

```powershell
Get-FileHash <archive>.zip -Algorithm SHA256
tar -xf <archive>.zip -C <dossier-de-restauration>
```

Comparer ensuite les empreintes et ne jamais écraser une copie existante sans
sauvegarde préalable.

## 10. Vérification des checkpoints

```powershell
git log --oneline --decorate --all
git show --stat <hash>
git diff --stat <hash>..<hash>
git status --porcelain=v1
git fsck --full
```

Le dépôt doit rester privé. Ne jamais changer sa visibilité en public.

## 11. Procédure testée ?

**Non testée sur une machine vierge à ce jour.** Après le premier push, tester :
clone dans un dossier temporaire, `npm ci`, `npm run typecheck`, suite de tests
de référence, puis restauration du profil dans un profil DSH neuf.

## 12. Clé privée de revue médicale

- Emplacement attendu : `~/.dsh/medical-review-ed25519.key`.
- Elle est **hors dépôt** et ne doit jamais être versionnée.
- Sauvegarde chiffrée obligatoire ; sa perte empêche de nouvelles signatures de
  revue.
- La clé publique correspondante est `docs/medical-review-public-key.pem`.

## 13. Règles de sécurité

- Jamais de token, mot de passe ou clé privée dans le dépôt ou cette doc.
- Jamais `.env.local` ni `.env` réel.
- Jamais la bibliothèque médicale locale ni de document médical original.
- Dépôt privé uniquement.
- Ne pas utiliser `git push --force`, `git reset --hard` ou `git clean`.
