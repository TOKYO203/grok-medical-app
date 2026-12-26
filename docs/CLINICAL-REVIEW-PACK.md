# Dossier de relecture clinique — corpus `private/content`

> Document opérationnel pour le médecin relecteur. **Aucune validation médicale
> n'est automatisée** : le Hub prépare la file d'attente et les contrôles, le
> relecteur humain relit et signe. Tant que la revue signée n'existe pas, chaque
> fiche reste `pending-medical-review` / `reviewedBy: null`.

## 1. État mesuré du corpus (2026-12-25)

Mesure reproduite depuis `docs/clinical-review-manifest.json` sur
`main` au commit `21cceacd18d3fe6d8c12faeba727a6c261092faa`.
Le manifeste est déterministe et porte une empreinte SHA-256 par fiche.

| Indicateur | Valeur |
|---|---|
| Fiches au total | **346** (236 pathologies, 110 signes) |
| Statut de revue | 346 `pending-medical-review`, 0 signée, 0 publiée |
| Relecteur humain renseigné | 0 fiche |
| Verdicts de validation structurelle | **346 PASS** |
| Erreurs de validation | **0** |
| Avertissements de validation | **0** |

**À savoir avant de relire** : la PR **#678** (`medical-hub/redflags-sources`)
a été fusionnée le 2026-12-15 (merge commit
`8b74098d578a89c19293241a6166d0e52776cd89`). Le manifeste courant de `main`
reflète cet état : les 346 fiches passent les contrôles structurels et aucun
avertissement n'est actuellement comptabilisé par ce validateur.

**Limite essentielle** : ces 346 PASS ne constituent pas une validation médicale.
Les 346 fiches restent en attente de revue humaine signée ; aucune fiche ne doit
être présentée comme médicalement validée ou publiée sur la seule base du manifeste.

## 2. File d'attente priorisée — `docs/clinical-review-manifest.json`

Manifeste généré par `scripts/clinical-review-manifest.mjs` (reproductible,
déterministe) : une entrée par fiche, triée P0 → P3, avec son **SHA-256 exact**
(celui que vérifie `medical_publish_gate`), son statut, son titre, sa spécialité,
ses compteurs (sources, `redFlags`, branches de mindmap, présence d'une branche
sécurité), ses attestations éditoriales et son verdict de validation.

Répartition mesurée dans le manifeste courant : **P0 = 7**, **P1 = 85**,
**P2 = 145**, **P3 = 109**.

| Priorité | Règle | Contenu |
|---|---|---|
| **P0** | 6 priorités du programme (AGENTS.md) | Éclampsie, Pré-éclampsie (signe), Hémorragies de la délivrance, État de choc, Polytraumatisme, Tuberculose, VIH |
| **P1** | Pathologies à ≥ 6 `redFlags[]` (hors P0) | 85 fiches à forte densité de signes d'alarme |
| **P2** | Autres pathologies | 145 fiches |
| **P3** | Fiches signes | 110 fichiers (109 hors P0) |

Régénérer après toute modification du corpus : `node scripts/clinical-review-manifest.mjs`
(ou `medical_test_run` sur `scripts/clinical-review-manifest.test.mjs`, qui
vérifie l'intégrité et réécrit le manifeste).

## 3. Checklist de relecture par fiche

Pour chaque entrée du manifeste (commencer par P0, puis P1) :

1. **Sources** — au moins une source vérifiable (`sources[]` : titre, année, URL/DOI,
   `verifiedAt`). Aucune source d'éditeur commercial interdite (UWorld, Amboss,
   Radiopaedia) ; les citations Elsevier/EM Consulte/MedG sont admises **citations
   seules** — vérifier qu'aucun texte ni image n'est reproduit.
2. **Signes d'alarme** — `redFlags[]` cohérents avec la conduite immédiate
   associée ; repris dans la branche mindmap « Sécurité — signes d'alarme ».
3. **Posologies** — aucune posologie chiffrée ; les valeurs chiffrées doivent être
   des seuils biologiques ou des critères (le code `POSOLOGY_OR_THRESHOLD` est un
   rappel de vérification ; lorsqu'il est présent, `thresholdsVerifiedAt` trace
   un contrôle éditorial daté, pas une validation médicale).
4. **Mindmap** — arbre lisible, branches fidèles au texte, branche sécurité
   présente (exigence du standard de fiche).
5. **Attestations** — `sourceReproductionVerifiedAt` et `thresholdsVerifiedAt`
   (si présentes) sont des attestations éditoriales datées, **pas** une validation
   clinique ; la relecture humaine les confirme ou les retire.
6. **Verdict** — relire, corriger si besoin (via l'Atelier pour le contenu), puis
   signer.

## 4. Signature et publication (procédure humaine)

Le gate `medical_publish_gate` exige, pour un PASS : schéma et scan sécurité
propres, `reviewStatus` publié avec un `reviewedBy` humain, **et** un enregistrement
de revue signé Ed25519 dont le hash SHA-256 correspond au fichier courant.

Un relecteur humain exécute, depuis la racine du dépôt :

```sh
node scripts/medical-review.mjs --file private/content/pathologies/<fiche>.json \
  --reviewer "Dr ..." --status published --note "..." --confirm
```

La CLI : valide la fiche (refuse les erreurs bloquantes) ; écrit
`reviewStatus`/`editorial.reviewStatus` et `editorial.reviewedBy` ; calcule le
SHA-256 final ; signe l'enregistrement avec la clé privée Ed25519 détenue par
l'humain, hors dépôt (`C:\Users\Admin\.dsh\medical-review-ed25519.key` côté
poste de relecture) ; écrit `.dsh-medical-reviews/<slug>.json`.

Vérifications : clé publique `docs/medical-review-public-key.pem` (keyId
`d8b51537528d8611` dans cette installation) ; le hash signé doit être celui de la
fiche **au moment de la signature** — toute modification ultérieure invalide la
revue et impose une nouvelle relecture. La clé privée ne doit jamais être
committée ni synchronisée.

**Limite non contournable** : le Hub, le Content et le QA ne peuvent pas produire
cette signature (elle exige la clé privée hors dépôt). Le Hub ne publie jamais et
ne modifie jamais `reviewStatus`/`reviewedBy` — l'Atelier les force à
`pending-medical-review` / `null`.

## 5. Contrôles automatiques associés

- `medical_content_validate` → 0 erreur sur chaque fiche ;
- `medical_security_scan` → 0 erreur (les avertissements `SOURCE_*` /
  `POSOLOGY_OR_THRESHOLD` sont des rappels de vérification, jamais des PASS
  implicites) ;
- `npm run content:check` / `medical_dev_run content-check` → PASS ;
- `medical_publish_gate --path <fiche>` → constate l'absence de revue signée
  tant que l'humain n'a pas signé (BLOCK attendu, pas un défaut).

## 6. Fichiers liés

- `docs/clinical-review-manifest.json` — manifeste généré (à committer avec le
  script et régénérer à chaque changement du corpus) ;
- `scripts/clinical-review-manifest.mjs` — générateur ;
- `scripts/clinical-review-manifest.test.mjs` — test d'intégrité + écriture du
  manifeste ;
- `docs/CLINICAL-VALIDATION.md` — protocole public de validation clinique ;
- `dsh-plugins/medical-studio/README.md` (section *Human review*) et
  `dsh-plugins/medical-studio/SECURITY.md` — gate et modèle de menace.
