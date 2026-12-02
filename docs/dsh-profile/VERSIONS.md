# Versions de référence

Date de l'export : **2026-12-01**.

| Composant | Version |
|---|---|
| DSH Desktop / bundles expérimentaux | `0.2.2-rc.5` |
| `dsh-context` | `0.87.2` |
| `dsh-plugin-security` | `0.5.0` |
| `@local/dsh-medical-studio` | `0.7.0` |
| `@local/dsh-conversation-journal` | `0.1.0` |
| Node.js (session de sauvegarde) | `v26.13.1` |
| npm | `11.20.0` |
| Git | `2.56.1.windows.1` |
| Windows | 11 Pro, build 26100 |

Remarques :

- `pnpm` et `dsh` ne sont pas dans le `PATH` de la session de sauvegarde ;
  utiliser l'installation DSH ou son pnpm embarqué.
- `pnpm-lock.yaml` est conservé comme **référence**. Après remplacement de
  `__REPO_ROOT__`, un `pnpm install` peut le régénérer ; vérifier les versions
  ci-dessus après installation.
- Les versions exactes des plugins sont dans leurs `package.json` respectifs.
