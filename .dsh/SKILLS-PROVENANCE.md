# Skills installés — provenance et licences

Installation du 2026-12-08 (mission DSH « skills GitHub »).
Répertoire de découverte DSH : `<projet>/.dsh/skills/` (rang 100, fournisseur `dsh-skill-filesystem`).

Aucun skill préexistant n'a été écrasé : le programme d'installation refusait toute cible existante.

| Skill (nom DSH) | Dépôt | Commit | Licence | Fichiers |
|---|---|---|---|---|
| `soap-note-structurer` | salikkhann/openmedskills | `795d892` (2026-08-30) | MIT | SKILL.md, references/references.md |
| `health-literacy-reviewer` | salikkhann/openmedskills | `795d892` (2026-08-30) | MIT | SKILL.md, references/references.md |
| `learning-objectives-designer` | ai-skills-without-borders/skills | `10504d9` (2026-12-08) | CC BY 4.0 (contenu) | SKILL.md, references/*.md (5) |
| `mindmap` | galiacheng/mindmap-skills | `20449b3` (2026-10-12) | MIT | SKILL.md, references/ (2), scripts/ (2) |
| `flashcard-generator` | JayRHa/AgentSkills | `f9a456b` (2026-10-14) | MIT | SKILL.md, references/card-principles.md, scripts/to_anki_csv.py |
| `web-design-guidelines` | vercel-labs/agent-skills | `5a37a63` (2026-11-20) | MIT (déclaré au README, pas de fichier LICENSE) | SKILL.md, references/command.md |
| `vercel-composition-patterns` | vercel-labs/agent-skills | `5a37a63` (2026-11-20) | MIT (déclaré au README, pas de fichier LICENSE) | SKILL.md, rules/ (10) |

## Modifications apportées aux fichiers amont

1. **`soap-note-structurer` et `health-literacy-reviewer`** : le champ `name:` du frontmatter portait un libellé (« SOAP Note Structurer »). DSH exige `^[a-z0-9]+(-[a-z0-9]+)*$` ; il a été remplacé par l'identifiant kebab-case déjà présent dans `id:`. Aucun autre octet modifié.
2. Aucun autre fichier n'a été édité : corps et références sont copiés tels quels.

## Éléments volontairement non installés

- `evals/`, `whats-new-2026.md`, `card.yaml` (métadonnées de dépôt, inutiles à l'exécution).
- `examples/photosynthesis-cards.md` (exemple non médical).
- `scripts/degrade-rich.test.mjs` (test du dépôt, pas une ressource du skill).
- Tout `node_modules`, `dist/`, `packs/` des dépôts (les skills proviennent des sources, pas des builds).

## Dépendances externes à l'exécution

- `mindmap` → `scripts/render.sh` appelle `npx --yes markmap-cli` **uniquement** pour l'option `--render` (HTML interactif). Le livrable garanti du skill est le Markdown ; sans `npx` le script sort en code 3 et le `.md` reste valide. **Aucune dépendance n'a été installée** et le script n'a pas été exécuté.
- `flashcard-generator` → `scripts/to_anki_csv.py` : bibliothèque standard Python seulement.
- `mindmap` → `scripts/degrade-rich.mjs` : modules `node:fs` seulement.

## Points d'attention relevés à l'audit

- `mindmap/SKILL.md` mentionne `scripts/parse-md.mjs` (chemin « poster ») : ce fichier **n'existe pas** dans le dépôt amont. Défaut amont, non corrigé ici.
- `web-design-guidelines/SKILL.md` contient une procédure de maintenance `curl …` : documentation destinée aux mainteneurs, jamais exécutée automatiquement.
