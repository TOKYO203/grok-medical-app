-- 0025 — Preuve de paiement privée + journal d'audit nominatif.
--
-- 1) `purchase_orders` reçoit le CHEMIN d'un objet privé (bucket Supabase
--    `payment-proofs`, jamais public). Le fichier n'est pas stocké en base :
--    seul le chemin, le type, la taille et l'empreinte SHA-256 sont persistés.
-- 2) `backoffice_audit_log` journalise QUI a fait quoi, quand, sur quel objet et avec
--    quel résultat. `actor` est l'email opérateur (jeton de session signé) ou
--    `admin-password` pour le secours CLI. Aucun secret ni clé n'y est écrit.

ALTER TABLE purchase_orders
  ADD COLUMN IF NOT EXISTS proof_object_path text,
  ADD COLUMN IF NOT EXISTS proof_content_type text,
  ADD COLUMN IF NOT EXISTS proof_size integer,
  ADD COLUMN IF NOT EXISTS proof_uploaded_at timestamptz;

CREATE TABLE IF NOT EXISTS backoffice_audit_log (
  id bigserial PRIMARY KEY,
  actor text NOT NULL CHECK (char_length(actor) BETWEEN 1 AND 320),
  action text NOT NULL CHECK (char_length(action) BETWEEN 1 AND 120),
  object_type text NOT NULL CHECK (char_length(object_type) BETWEEN 1 AND 80),
  object_id text NOT NULL CHECK (char_length(object_id) BETWEEN 1 AND 200),
  result text NOT NULL CHECK (result IN ('success', 'error')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS backoffice_audit_log_created_idx
  ON backoffice_audit_log (created_at DESC);

CREATE INDEX IF NOT EXISTS backoffice_audit_log_object_idx
  ON backoffice_audit_log (object_type, object_id, created_at DESC);
