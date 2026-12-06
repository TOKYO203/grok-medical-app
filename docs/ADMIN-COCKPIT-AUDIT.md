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
| Preuve de paiement | **Consultable par l'opérateur depuis le lot 3** : bucket Supabase privé `payment-proofs`, URL signée de 60 s, accès journalisé. Repli digest seul si l'upload a échoué. |
| Journal d'audit | `backoffice_audit_log` (acteur = email opérateur, action, objet, résultat, date) pour achats, signalements, licences et consultation de preuve. |
| Cockpit | Aucun compteur réel : `/admin` n'affiche qu'une liste statique de modules |

**Identité opérateur (lot 3)** : le jeton de session porte désormais l'email
opérateur, validé côté serveur contre `ADMIN_EMAILS`. Ce n'est pas encore
`is_admin` (le mot de passe reste partagé), mais chaque action est attribuée à
un email et journalisée. `docs/V1-READINESS.md` (P0-9) reste la cible à moyen
terme.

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
2. `/admin-reports` et `/admin-licences` enregistrent désormais **qui** agit :
   l'email opérateur est porté par le jeton de session et écrit dans
   `backoffice_audit_log` avec l'action, l'objet, le résultat et la date.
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
| Données absentes / insuffisantes | **Résolu au lot 3** : preuve stockée en privé et consultable via URL signée ; `payment_submitted_at` exposé indirectement ; dates affichées ; filtres et confirmations livrés. Reste : le nom de l'acheteur n'est pas affiché (seulement l'Optimus ID). |

Preuve de paiement — état livré (lot 3) :

- `src/components/premium-purchase-flow.tsx` dépose le fichier sur
  `/api/purchase-proof` ; le serveur calcule lui-même le SHA-256, vérifie
  l'appartenance et l'état `proof_ready`, puis écrit dans le bucket Supabase
  **privé** `payment-proofs` (`proof_object_path`, type, taille).
- L'opérateur appelle `getPaymentProofUrl` (session admin) ; le serveur fabrique
  une URL signée de 60 s et écrit `payment_proof.view` dans `backoffice_audit_log`.
- Si l'upload échoue, le repli manuel reste possible : seul le digest est
  enregistré et l'UI affiche « aucun fichier stocké — non consultable ».
- Aucune URL publique, aucun blob, aucun chemin brut n'est renvoyé au client.

### 2.3 Signalements `/admin-reports`

| Critère | Constat |
|---|---|
| Source de données | Table `content_reports` (Postgres serveur) |
| Route / service serveur | `src/lib/content-reports-admin.ts` : `listContentReportsForAdmin`, `reviewContentReport`, `verifyAdminKey` |
| Contrôle d'accès | Page : cookie admin. Données : `requireAdminKey` (mot de passe partagé / HMAC), throttle 60/min |
| États possibles | `new`, `reviewing`, `resolved`, `rejected` |
| Actions disponibles | Changer le statut (`reviewContentReport`) ; `resolved_at` renseigné pour `resolved`/`rejected` |
| Données absentes / insuffisantes | **Résolu au lot 3** : email acteur écrit dans `backoffice_audit_log`, `location` et version affichées, filtres URL, confirmation avant rejet. Reste : pas de contrainte de transition (un `resolved` peut redevenir `new`), à ajouter dans une migration dédiée. |

### 2.4 Licences `/admin-licences`

| Critère | Constat |
|---|---|
| Source de données | Table `activation_keys` (Postgres serveur) |
| Route / service serveur | `src/lib/activation-keys-admin.ts` : `listActivationKeysForAdmin`, `issueLicense`, `revokeLicense` |
| Contrôle d'accès | Page : cookie admin. Données : `requireAdminKey`, throttle 60/min |
| États possibles | calculés : `pending` (pas d'`activated_at`), `active`, `expired` (`expires_at` passé), `revoked` (`revoked_at`) |
| Actions disponibles | Générer une clé (affichée une seule fois), révoquer |
| Données absentes / insuffisantes | **Résolu au lot 3** : `purchase_reference` sélectionnée et exposée, recherche serveur `optimus_id`/`id`, mise en évidence des expirations, confirmation avant révocation, email acteur dans `backoffice_audit_log`. |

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
| Qui a fait quoi (signalements/licences) | **livré au lot 3** | `backoffice_audit_log` (migration 0025) + email opérateur porté par le jeton |
| Consultation du reçu | **livrée au lot 3** | bucket privé `payment-proofs`, URL signée 60 s, journal `payment_proof.view` |
| Contrainte de transition signalement | absente | migration dédiée à proposer (hors lot 3) |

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

## 6. Décision d'identité (lot 3)

Le lot 3 **ne remplace pas** `ADMIN_PASSWORD` par `is_admin` : ce basculement
reste la cible d'infrastructure (`docs/V1-READINESS.md` P0-9). Il ajoute une
**identité opérateur déclarée et validée côté serveur** :

- l'écran `/admin-login` demande **email opérateur + mot de passe** ;
- `/api/admin-verify` vérifie le mot de passe puis exige que l'email appartienne
  à `ADMIN_EMAILS` ; en production, une allowlist vide refuse tout le monde ;
- le jeton HMAC v2 porte l'email (`<b64url(actor)>.<issuedAt>.<mac>`) ; les
  anciens jetons sans acteur sont refusés, ce qui force une reconnexion ;
- `requireAdminKey` renvoie `{ actor }`, et chaque mutation écrit une ligne
  `backoffice_audit_log` (acteur, action, objet, résultat, date).

C'est une identité **déclarée** (le mot de passe reste partagé) mais elle est
contrainte par une allowlist serveur et attribue chaque action à un email. Le
passage à `is_admin` (session Supabase nominative) reste à faire.

**Blocages restants** : identité cryptographique par personne (`is_admin`),
contrainte de transition des signalements.

---

## 7. Statut de livraison

| Élément | État |
|---|---|
| Audit ci-dessus | livré dans ce document |
| `getAdminOverview` + cockpit 4 blocs + file « À traiter » | livré, sans migration |
| Filtres URL des quatre pages | livrés |
| Session admin → actions d'achat | livrée : `assertPurchaseOperator` accepte le jeton admin (repli `PURCHASE_ADMIN_USER_IDS`) |
| Confirmation rejet / remboursement / révocation | livrée |
| Preuve de paiement | **livrée au lot 3** : bucket privé, URL signée 60 s, accès journalisé |
| Auteur des actions signalements/licences | **livré au lot 3** : email dans `backoffice_audit_log` (migration 0025) |
| Journal d'audit UI | **livré** : `/admin-journal` |
| Tests | `overview-model.test.ts`, `scripts/admin-cockpit.test.mjs`, `scripts/admin-audit-proof.test.mjs`, `scripts/admin-audit-proof-sql.test.mjs`, `tests/e2e/admin.spec.ts` |

Commandes de validation exécutées :

```text
npm run typecheck   → 0 erreur
npm run lint        → 0 erreur (5 avertissements préexistants)
npm test            → suite complète, 0 échec
npm run build:prod-path → OK
npx playwright test tests/e2e/admin.spec.ts → 2/2
```

---

## 8. Lot 3 — preuve privée et journal nominatif

| Fichier | Rôle |
|---|---|
| `migrations/0025_admin_audit_and_payment_proofs.sql` | `proof_object_path` / type / taille / date + table `backoffice_audit_log` |
| `src/server/payment-proof-storage.server.ts` | bucket privé `payment-proofs`, upload, URL signée 60 s |
| `src/routes/api.purchase-proof.ts` | upload authentifié, propriété + état `proof_ready`, digest serveur |
| `src/lib/admin/audit.server.ts` | écriture `backoffice_audit_log` |
| `src/lib/admin/audit.ts` | lecture du journal (session admin) |
| `src/routes/admin-journal.tsx` | page `/admin-journal` |
| `src/lib/security/admin-auth.server.ts` | jeton v2 avec email opérateur, `readAdminSessionToken`, `requireAdminKey → {actor}` |
| `src/routes/api.admin-verify.ts` | validation email contre `ADMIN_EMAILS`, signature du jeton |
| `src/routes/admin-login.tsx` | champ email opérateur + stockage de l'acteur |
| `src/routes/admin-achats.tsx` | bouton « Ouvrir la preuve (60 s) », repli digest honnête |
| `src/components/premium-purchase-flow.tsx` | dépôt de la preuve avant vérification, repli manuel |

Le bucket `payment-proofs` est créé en privé au premier dépôt. Aucune URL
publique n'est construite. Les secrets requis (`SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY`) sont poussés vers le Worker par le workflow de
déploiement, qui applique aussi les migrations embarquées avant de déployer.

**Pourquoi `backoffice_audit_log` et non `admin_actions`** : le schéma de
production contient déjà une table `admin_actions` (journal éditorial avec
`admin_user_id`, `action`, `target_id`). La migration a donc créé un journal
distinct, `backoffice_audit_log`, pour ne pas altérer ni confondre ce journal
existant. La migration 0025 est idempotente et crée cette table séparée.
