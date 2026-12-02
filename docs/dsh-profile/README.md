# Profil DSH Desktop — export nettoyé

Export de référence du profil DSH `desktop` utilisé pour Grok Medical App /
DSH Medical Studio, daté du **2026-12-03** (Medical Studio `0.7.5` : Hub capable
de diagnostiquer, chercher dans la bibliothèque locale et le web, gérer le
serveur de dev, vérifier une preview locale avec capture headless optionnelle,
déléguer à Dev les missions auth / paiements / cloud sur accord explicite,
livrer une branche `medical-hub/*` — commit, push, PR — lire le statut CI, merger
sur ordre explicite, lancer typecheck/lint/tests explicites et exécuter ses
runners fixes même quand le sandbox de l'hôte n'est que partiel, sans jamais
publier). Mode d'emploi : `docs/HUB-MEDICAL-GUIDE.md`.

Il accompagne la sauvegarde GitHub privée du projet. Il ne remplace pas le
profil actif : la restauration doit se faire dans un **nouveau profil**, puis
validation avant bascule.

## Contenu

| Fichier | Rôle |
|---|---|
| `package.json` | dépendances et liste des bundles du profil |
| `cordis.yml` | racine du profil (liste vide, patchs appliqués par-dessus) |
| `cordis.patch.yml` | configuration réelle : presets médicaux, guards, outils |
| `pnpm-lock.yaml` | référence des versions résolues (à régénérer après substitution) |
| `pnpm-workspace.yaml` | configuration pnpm du profil |
| `VERSIONS.md` | versions de référence |

## Ce qui n'est pas inclus

- `node_modules/` (à réinstaller)
- `.dsh/` (sessions, transcripts, historique local)
- `.plugin-manager/` (cache interne)
- secrets, `.env`, tokens, clés privées, enregistrements de revue
- le journal local `.dsh-medical-audit/`

## Placeholder

`__REPO_ROOT__` désigne le chemin absolu du dépôt cloné, avec des slashes
avant.

Exemples :

- Windows : `C:/Users/<vous>/grok-medical-app`
- WSL : `/mnt/c/Users/<vous>/grok-medical-app`

## Restauration

1. Cloner le dépôt privé (voir `docs/backup-and-recovery.md`).
2. **Ne pas écraser le profil actif.** Créer un nouveau dossier de profil, par
   exemple `%USERPROFILE%\.dsh\profiles\grok-medical-restore`.
3. Copier les fichiers de ce dossier dans ce nouveau profil.
4. Remplacer `__REPO_ROOT__` dans `package.json`, `cordis.patch.yml` et
   `pnpm-lock.yaml` par le chemin réel du dépôt.
5. Installer les dépendances avec le gestionnaire du profil. DSH embarque son
   propre pnpm ; si `pnpm` n'est pas dans le `PATH`, utiliser celui de
   l'installation DSH ou, à défaut, `npm install` :
   ```powershell
   cd $env:USERPROFILE\.dsh\profiles\grok-medical-restore
   pnpm install
   ```
6. Démarrer DSH avec ce profil et vérifier que les presets et outils médicaux
   apparaissent. Ne basculer le profil actif qu'après validation.
7. Vérifier que `dsh-plugins/medical-studio` et
   `dsh-plugins/conversation-journal` existent bien dans le dépôt cloné.

## Mise à jour

- Modifier `cordis.patch.yml`, **jamais** `cordis.yml`.
- Garder `allowedRoot` et `workspaceRoot` synchronisés avec le chemin réel du
  dépôt.
- Réinstaller le profil, redémarrer DSH, puis revalider les presets.
- Ne jamais versionner `node_modules/`, `.dsh/`, `.plugin-manager/` ou un
  secret.

## Sécurité

- Aucun token GitHub n'est présent dans cet export.
- La clé privée de revue médicale (`~/.dsh/medical-review-ed25519.key`) est
  **hors dépôt** : elle doit être sauvegardée chiffrée séparément.
- La clé publique `docs/medical-review-public-key.pem` peut être versionnée.
- Le profil DSH actif et cet export ont été mis à jour ensemble en 0.6.0 ; la
  restauration doit toujours se faire dans un **nouveau** profil.
