# Hub médical — mode d'emploi

Le Hub médical est le preset DSH `medical-hub` du Medical Studio d'Optimus. Il
diagnostique le corpus, délègue aux agents spécialisés, vérifie ce qu'il avance,
et livre son travail sur une branche Git. Il ne publie jamais de contenu médical
et ne merge jamais.

## 1. Avant de commencer

1. Quitte puis relance DSH (le Host garde l'ancienne révision des presets en
   mémoire).
2. Ouvre une **nouvelle session** et choisis le preset **Hub médical**.
3. Vérifie que le dépôt est sur `main` et à jour. Le Hub sait le faire :
   `medical_git sync`.

Une session déjà ouverte garde le preset chargé au moment de sa création.

## 2. Premier message

Le Hub commence par mesurer, pas par supposer. Si tu écris simplement
« bonjour » ou « où en est-on ? », il lance `medical_hub_status` et répond en
cinq lignes : total de fiches, fiches bloquées, blocages dominants, état des six
priorités, trois actions proposées.

Exemples de demandes :

| Tu écris | Il fait |
|---|---|
| « Où en est le corpus ? » | Tableau de bord complet, pas un comptage à la main |
| « Audite la fiche éclampsie » | Validation, scan sécurité, gate, verdict PASS/BLOCK |
| « Corrige les champs manquants de la fiche X » | Délègue à l'Atelier, puis relit le résultat |
| « Corrige le bug de calcul du score » | Délègue à Dev, lance les tests concernés, livre |
| « Prépare une livraison » | `sync`, branche `medical-hub/*`, commit, push, PR, `checks` |
| « Que peux-tu faire ? » | Liste ses huit presets, ses onze outils et ses limites |

## 3. Ce qu'il sait faire

### 3.1 État du corpus

`medical_hub_status` valide les 346 fiches en une passe avec le même schéma et la
même politique que la QA, puis rend :

- `corpus` : total, pathologies, signes, répartition par `reviewStatus` ;
- `triage` : fiches bloquées triées, codes d'erreur par fiche, nombre d'erreurs ;
- `priorities` : couverture des six priorités d'AGENTS.md (`missing`, `blocked`,
  `needs-review`, `partial`, `ok`) ;
- `nextActions` : les actions bornées, priorités d'abord.

Un code est un **constat automatique**, pas un diagnostic : `DISCLAIMER` et
`DOSAGE_POLICY` sont structurels ; `POSOLOGY_NUMBER` est une donnée médicale.

### 3.2 Auditer une fiche

`medical_content_validate`, `medical_security_scan` et `medical_publish_gate`
donnent le verdict et les preuves. Le gate exige une revue humaine **signée** :
le Hub peut le constater, jamais le produire.

### 3.3 Écrire ou corriger une fiche

Le Hub n'a pas `write`/`edit`. Il délègue à l'**Atelier contenu** avec
`medical_delegate (target content)`. L'Atelier écrit une fiche à la fois via
`medical_apply_fiche`, qui force `reviewStatus: pending-medical-review` et
`reviewedBy: null`. La relecture humaine reste obligatoire.

### 3.4 Auditer en lecture seule

Délégation `target qa` : audit indépendant, verdict PASS, PASS WITH FIXES ou
BLOCK, sans modification. La QA reçoit aussi le tableau de bord.

### 3.5 Développer et tester

Délégation `target dev` : objectif, chemins attendus et critères d'acceptation
vérifiables. Dev écrit sous `src/` et `tests/` (hors chemins protégés), lance le
typecheck et des tests explicites. Le Hub peut ensuite lancer lui-même
`medical_dev_run typecheck` et `medical_test_run` sur les fichiers concernés.

### 3.6 Livrer

`medical_git` expose neuf actions bornées :

| Action | Effet | Rails |
|---|---|---|
| `status` / `diff` / `log` | lire le dépôt | lecture seule |
| `checks` | lire la CI de la PR | checks requis d'abord |
| `sync` | `fetch` + fast-forward de `main` | jamais de force |
| `branch` | créer `medical-hub/*` | part de `origin/main` par défaut |
| `commit` | committer des fichiers déclarés | secrets, index hors périmètre et lint contenu refusés |
| `push` | pousser la branche courante | jamais `main`, jamais de force |
| `pr` | ouvrir la PR vers `main` | merge impossible |

Le workflow complet :

```text
sync → branch → commit → push → pr → checks → (le fondateur merge)
```

## 4. Ce qu'il refuse — et pourquoi

| Refus | Raison |
|---|---|
| Merger une PR, déployer | le merge et la mise en production restent humains |
| Pousser `main`/`master`, forcer | `main` déploie le Worker ; la protection exige une PR |
| Publier ou signer une fiche | le gate exige une signature Ed25519 que le Hub ne peut pas produire |
| Écrire une fiche ou un fichier | pas de `write`/`edit` ; l'Atelier écrit, la revue humaine valide |
| Shell, `npm test` complet | aucune commande arbitraire ; la CI lance la suite complète |
| Correction de masse sans accord | une migration de 189 fiches a été faite par script, pas par le Hub |

## 5. Lire son rapport

Un rapport de Hub contient normalement : le constat chiffré, les délégations
avec leur `childId`, les tests **réellement** lancés (ou « aucun »), le hash du
commit, l'URL de la PR, le statut `checks` (`green`, `pending`, `red`) et les
blocages. S'il dit « non exécuté », c'est qu'il ne l'a pas exécuté.

## 6. Trois scénarios concrets

### « Où en est le corpus ? »

1. `medical_hub_status` ;
2. réponse : 27 fiches bloquées, 25 posologies, 1 carte mentale, 210 PASS WITH
   FIXES, priorités toutes sans relecture signée ;
3. trois actions : traiter les posologies (médecin), corriger la carte mentale,
   faire signer une priorité.

### « Corrige la fiche asthme »

1. lecture de la fiche et du standard ;
2. délégation `content` d'une seule fiche ;
3. `medical_content_validate` + `medical_security_scan` ;
4. rapport : chemin, verdict, points à faire relire ;
5. le fondateur lance `scripts/medical-review.mjs` pour signer.

### « Corrige le bug du score et livre »

1. délégation `dev` avec critères d'acceptation ;
2. `medical_test_run` sur les tests nommés ;
3. `medical_git sync` puis `branch medical-hub/fix-score` ;
4. `commit` des seuls fichiers déclarés, `push`, `pr` ;
5. `checks` : le Hub rapporte le statut réel ; le fondateur merge.

## 7. Sécurité et limites

- Le guard est une politique applicative DSH, pas un sandbox OS.
- Les tests explicites exécutent du code : le sandbox limite les effets, il ne
  rend pas un test inoffensif.
- Le push utilise le credential helper local ; si le sandbox le bloque, il
  retente une fois avec le jeton `gh` en en-tête HTTP, sans le journaliser.
- `main` est protégée : PR obligatoire, quatre checks requis, branche à jour,
  force et suppression refusés, admins soumis.
- Vercel et le CodeQL legacy échouent parfois hors périmètre requis ; ce n'est
  pas un blocage de merge (voir `docs/DECISIONS.md`, REL-2).
- Le Hub ne remplace ni la relecture médicale, ni `npm test`, ni
  `npm run content:check`.

## 8. Dépannage

| Symptôme | Cause probable | Action |
|---|---|---|
| Les nouveaux outils n'apparaissent pas | DSH n'a pas redémarré | quitter, relancer, nouvelle session |
| `GIT_PUSH_FAILED` | credential helper bloqué et `gh` non authentifié | `gh auth login`, puis réessayer |
| PR bloquée « branch is behind » | `main` a avancé | `medical_git sync`, puis mettre à jour la branche |
| `checks` reste `red` | Vercel/CodeQL legacy | vérifier les checks requis (`--required`) |
| « non exécuté » | le Hub n'a pas de preuve | demander la commande ou la délégation correspondante |

## 9. Références

- `docs/MEDICAL-STUDIO.md` — architecture, outils, sécurité, état du corpus.
- `docs/DECISIONS.md` — décisions MS-*, OPS-*, REL-*.
- `docs/STANDARD-FICHES-COMPLET.md` — cahier des charges des fiches.
- `docs/MISSION-INTERNATIONAL.md` — priorités produit.
