# Back-office Optimus — audit avant transformation de `/admin`

**Date** : 2026-12-06
**Périmètre** : `/admin`, `/admin-achats`, `/admin-reports`, `/admin-licences`, leurs
server functions et le modèle d'accès associé.
**Méthode** : lecture du code réel (`src/routes`, `src/lib`, `src/features`, `migrations`,
`server/middleware`), sans exécuter d'action de paiement, de remboursement ou de licence.

> Règle de lecture : une valeur affichée par le navigateur (statut, montant, produit,
> `adminKey`, `localStorage`) n'est **jamais** une autorisation. Toutes les décisions
> sensibles sont relues côté serveur.

---

## 0. Verdict court

| Sujet | État constaté |
|---|---|
| Accès aux pages `/admin*` | Cookie serveur `optimus_admin` (HMAC 7 j dérivé de `ADMIN_PASSWORD`) ; en production, absence de secret = **403 fail-closed** |
| Données signalements / licences | Server functions protégées par `requireAdminKey` (mot de passe partagé ou jeton HMAC) |
| Données achats | Server functions protégées par `assertPurchaseOperator` (session admin `requireAdminKey`, repli `PURCHASE_ADMIN_USER_IDS`) |
| Preuve de paiement | **Non consultable dans l'app** : seul un SHA-256 et une référence opérateur sont persistés (`migrations/0010_purchase_verification.sql` le dit explicitement) |
| Journal d'audit | Achats : `purchase_order_events` (acteur = `context.userId`). Signalements / licences : **aucun acteur enregistré** |
| Cockpit | Aucun compteur réel : `/admin` n'affiche qu'une liste statique de modules |

**Blocage d'identité à trancher** : le dépôt fait coexister deux autorisations admin.
`docs/V1-READINESS.md` (P0-9) recommande une seule porte `is_admin` ; ce n'est pas le
modèle déployé aujourd'hui. Le cockpit réutilise la porte existante (session admin
partagée) pour les lectures **et** pour les mutations d'achat ; `PURCHASE_ADMIN_USER_IDS`
reste un repli Better Auth. Aucun second système n'est créé. Voir § 6.

---

## 1. Modèle d'accès actuellement utilisé (page par page)

| Page | Garde de la page (HTML) | Garde des server functions | Identité réellement connue | localStorage |
|---|---|---|---|---|
| `/admin` | `server/middleware/admin-guard.ts` : cookie `optimus_admin` valide, sinon 403 (prod) | aucune (page statique) | aucune | jeton HMAC `optimus.admin.session.v2` |
| `/admin-achats` | même cookie | `assertPurchaseOperator` : session admin (`requireAdminKey`) **ou** repli `PURCHASE_ADMIN_USER_IDS` | nom d'utilisateur Better Auth si repli, sinon `admin-session` | jeton HMAC (pour rien dans les appels achats) |
| `/admin-reports` | même cookie | `requireAdminKey(adminKey, "admin-reports")` | aucune (mot de passe partagé) | jeton HMAC |
| `/admin-licences` | même cookie | `requireAdminKey(adminKey, "admin-licences")` | aucune (mot de passe partagé) | jeton HMAC |
| `/admin-login` | public (porte d'entrée) | `/api/admin-verify` : PBKDF2 (`admin_config`) ou `ADMIN_PASSWORD`, throttle 10/5 min | aucune | reçoit le jeton après vérification |

Conséquences vérifiées :

1. `/admin-achats` accepte la **session admin partagée** (`requireAdminKey`) et
   conserve `PURCHASE_ADMIN_USER_IDS` comme repli Better Auth. C'est la même porte
   que `/admin-reports` et `/admin-licences` : un opérateur muni du mot de passe
   peut valider, livrer, rejeter ou rembourser. L'acteur journalisé est alors
   `admin-session`.
2. `/admin-reports` et `/admin-licences` ne savent pas **qui** agit : le mot de passe est
   partagé, il n'existe ni `admin_user_id`, ni table `admin_actions` côté serveur
   (`grep admin_actions` sur `src/` et `migrations/` : aucune occurrence).
3. Le jeton du localStorage n'est **pas** une autorisation à lui seul : chaque server
   function le re-vérifie (`verifyAdminSessionToken` / `requireAdminKey`). Un
   `localStorage` forgé ne donne donc aucune action.
4. `getAdminKey()` côté client ne sert qu'à **afficher** l'interface ; le serveur ne fait
   jamais confiance à cette valeur sans revérification.

---

## 2. Audit par domaine

### 2.1 Cockpit `/admin`

| Critère | Constat |
|---|---|
| Source de données | Aucune. `MODULES` est un tableau codé en dur |
| Route / service serveur | Aucun. Seul le middleware de page |
| Contrôle d'accès | Cookie `optimus_admin` (page) + `getAdminKey()` (affichage) |
| États possibles | `none` / `expired` / `valid` (session locale) |
| Actions disponibles | Liens de navigation uniquement |
| Données absentes | Compteurs réels, file « À traiter », dates, états vides, liens filtrés |

### 2.2 Achats `/admin-achats`

| Critère | Constat |
|---|---|
| Source de données | Table `purchase_orders` (Postgres serveur, `DATABASE_URL`) via `listPremiumPurchaseOrdersForAdmin` |
| Route / service serveur | `src/lib/purchase-orders.ts` : `listPremiumPurchaseOrdersForAdmin`, `reviewPremiumPurchaseOrder` |
| Contrôle d'accès | Page : cookie admin. Données : `assertPurchaseOperator` (session admin vérifiée, repli `PURCHASE_ADMIN_USER_IDS`) |
| États possibles | `created`, `instructions_requested`, `proof_ready`, `verification_pending`, `payment_verified`, `delivered`, `rejected`, `refunded` |
| Actions disponibles | `payment_verified`, `delivered`, `rejected`, `refunded` ; machine à états + trigger SQL `guard_purchase_order_status_transition` ; événements dans `purchase_order_events` |
| Données absentes / insuffisantes | **Preuve de paiement non consultable** (digest seulement) ; `payment_submitted_at` non exposé ; date de soumission non affichée ; pas de filtre ; pas de confirmation ; devise non affichée ; pas de nom d'opérateur (seulement un id) |

Vérification demandée sur la preuve :

- `src/components/premium-purchase-flow.tsx` calcule `fileSha256(proof)` et envoie
  `proofDigest` ; le fichier est partagé via `shareOrCopy()` (feuille de partage /
  presse-papiers) mais **jamais uploadé**.
- `migrations/0010_purchase_verification.sql` ligne 2 : « The receipt/proof file itself is
  not persisted here; only a digest and the operator transaction reference. »
- `AdminPurchaseOrder` ne contient ni URL, ni blob, ni chemin de fichier.

**Conclusion honnête : l'administrateur ne peut pas ouvrir le reçu dans l'application.**
Il peut seulement recouper `payment_reference` (référence de transaction) avec le canal
officiel de l'opérateur, et vérifier que le digest soumis n'a pas déjà servi (index unique).

### 2.3 Signalements `/admin-reports`

| Critère | Constat |
|---|---|
| Source de données | Table `content_reports` (Postgres serveur) |
| Route / service serveur | `src/lib/content-reports-admin.ts` : `listContentReportsForAdmin`, `reviewContentReport`, `verifyAdminKey` |
| Contrôle d'accès | Page : cookie admin. Données : `requireAdminKey` (mot de passe partagé / HMAC), throttle 60/min |
| États possibles | `new`, `reviewing`, `resolved`, `rejected` |
| Actions disponibles | Changer le statut (`reviewContentReport`) ; `resolved_at` renseigné pour `resolved`/`rejected` |
| Données absentes / insuffisantes | Aucun `resolved_by` / acteur ; aucune table d'audit ; aucune contrainte de transition (un `resolved` peut redevenir `new`) ; `location` non affichée ; filtre non porté par l'URL ; rejet sans confirmation |

### 2.4 Licences `/admin-licences`

| Critère | Constat |
|---|---|
| Source de données | Table `activation_keys` (Postgres serveur) |
| Route / service serveur | `src/lib/activation-keys-admin.ts` : `listActivationKeysForAdmin`, `issueLicense`, `revokeLicense` |
| Contrôle d'accès | Page : cookie admin. Données : `requireAdminKey`, throttle 60/min |
| États possibles | calculés : `pending` (pas d'`activated_at`), `active`, `expired` (`expires_at` passé), `revoked` (`revoked_at`) |
| Actions disponibles | Générer une clé (affichée une seule fois), révoquer |
| Données absentes / insuffisantes | `purchase_reference` existe en base (migration `0010`) mais **n'est pas sélectionné/exposé** ; aucune recherche ; expiration non mise en évidence ; révocation sans confirmation ; aucun acteur/audit ; `key_hash` tronqué affiché (inoffensif mais inutile) |

---

## 3. Ce qui manque pour une gestion complète (sans changement de schéma)

| Besoin | Disponible aujourd'hui | Changement minimal proposé |
|---|---|---|
| Compteur « paiements à vérifier » | `purchase_orders.status = verification_pending` | Server fn agrégée (fait dans ce lot) |
| Compteur « commandes payées à livrer » | `status = payment_verified` | idem |
| Compteur « signalements nouveaux » | `content_reports.status = new` | idem |
| Compteur « licences expirées / expirant bientôt » | `activation_keys.expires_at` | idem (fenêtre 14 j) |
| File « À traiter » triée du plus ancien au plus récent | Dates `created_at`, `payment_submitted_at`, `expires_at` | idem |
| Lien licence → commande | `activation_keys.purchase_reference` existe | l'exposer en lecture (`AdminLicense.purchaseReference`) |
| Recherche licence | `optimus_id`, `id` | clause SQL `ilike` |
| Qui a fait quoi (signalements/licences) | **absent** | **migration séparée** `admin_actions` ou colonnes `resolved_by` ; à valider avant écriture |
| Consultation du reçu | **absent** (digest seulement) | **proposition séparée** : stockage objet privé + URL signée courte + journal d'accès. Hors périmètre de ce lot |

---

## 4. Plan de fichiers du lot cockpit

| Fichier | Nature | Rôle |
|---|---|---|
| `src/lib/admin/overview-model.ts` | nouveau (pur) | types + agrégation + tri de la file « À traiter », testable sans serveur |
| `src/lib/admin/overview.ts` | nouveau (server fn) | `getAdminOverview({ adminKey })`, `requireAdminKey`, 4 requêtes agrégées, aucune donnée sensible |
| `src/routes/admin.tsx` | modifié | cockpit : 4 blocs de compteurs, états vides, file « À traiter », liens filtrés |
| `src/routes/admin-achats.tsx` | modifié | dates, devise, référence, avertissement preuve, confirmations, filtre URL |
| `src/routes/admin-reports.tsx` | modifié | filtre URL, contenu + version + emplacement, confirmations, état nouveau |
| `src/routes/admin-licences.tsx` | modifié | mise en évidence expiration, recherche, lien commande, confirmation révocation |
| `src/lib/activation-keys-admin.ts` | modifié | expose `purchaseReference`, ajoute `search` |
| `src/lib/purchase-orders.ts` + `src/features/purchase/shared/types.ts` | modifiés | expose `paymentSubmittedAt` (déjà en base) |
| `src/lib/admin/overview-model.test.ts` | nouveau | compteurs, tri, états vides (modèle pur) |
| `scripts/admin-cockpit.test.mjs` | nouveau | garde serveur, liens filtrés, confirmations, absence de secrets/preuves |
| `tests/e2e/admin.spec.ts` | nouveau | `/admin` sans session n'affiche aucune donnée, `/admin-login` mobile |
| `docs/DECISIONS.md` | modifié | décision + limites assumées |

**Aucune migration de base dans ce lot.** Les deux manques structurels (acteur d'audit,
stockage de la preuve) sont documentés et proposés séparément.

---

## 5. Règles de sécurité appliquées au lot

1. Aucun statut, montant, produit ou id d'acteur envoyé par le navigateur n'est accepté :
   les server functions relisent la ligne en base et valident la transition.
2. `getAdminOverview` exige `requireAdminKey` **avant** toute requête SQL.
3. Les réponses de l'overview ne contiennent ni digest, ni référence de transaction, ni
   clé, ni hash : uniquement des compteurs, des libellés et des liens internes.
4. Les actions sensibles (rejet, remboursement, révocation) demandent une confirmation
   explicite. La livraison reste distincte de la validation du paiement.
5. Aucun paiement, remboursement ou révocation n'est déclenché pendant les tests.

---

## 6. Décision d'identité pour ce lot

Le lot **ne crée pas** de second système d'authentification et **ne remplace pas**
`ADMIN_PASSWORD` par `is_admin` : ce basculement est une décision d'infrastructure
(`docs/V1-READINESS.md` P0-9) qui exige une session Supabase et une migration.

- Les **lectures agrégées** du cockpit passent par la porte existante
  (`requireAdminKey`), comme `/admin-reports` et `/admin-licences`.
- Les **mutations d'achat** passent par la même porte (`assertPurchaseOperator` →
  `requireAdminKey`). `PURCHASE_ADMIN_USER_IDS` reste un repli Better Auth. Le
  journal `purchase_order_events` inscrit `admin-session` quand l'action vient du
  mot de passe partagé, et le vrai `user_id` quand elle vient du repli.
- La page `/admin-achats` n'affiche plus « Accès opérateur requis » pour un
  opérateur muni du mot de passe : elle charge et agit normalement.

**Blocages à traiter dans une décision ultérieure** : identité nominative unique
(`is_admin` + `admin_actions`), stockage privé de la preuve de paiement.

---

## 7. Statut de livraison (même date)

| Élément | État |
|---|---|
| Audit ci-dessus | livré dans ce document |
| `getAdminOverview` + cockpit 4 blocs + file « À traiter » | livré, sans migration |
| Filtres URL des quatre pages | livrés |
| Session admin → actions d'achat | livrée : `assertPurchaseOperator` accepte le jeton admin (repli `PURCHASE_ADMIN_USER_IDS`) |
| Confirmation rejet / remboursement / révocation | livrée |
| Preuve de paiement | **non livrée** : impossible sans stockage ; documentée et proposée |
| Auteur des actions signalements/licences | **non livré** : nécessite une migration ; documenté et proposé |
| Tests | `overview-model.test.ts`, `scripts/admin-cockpit.test.mjs`, `tests/e2e/admin.spec.ts` ; `npm run typecheck`, `npm run lint`, `npm test` verts |

Commandes de validation exécutées :

```text
npm run typecheck   → 0 erreur
npm run lint        → 0 erreur (5 avertissements préexistants)
npm test            → 281+ tests, 0 échec
npx playwright test tests/e2e/admin.spec.ts → 2/2
```
