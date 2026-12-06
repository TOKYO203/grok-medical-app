-- 0025 — Preuve de paiement privée + journal d'audit nominatif.
--
-- 1) `purchase_orders` reçoit le CHEMIN d'un objet privé (bucket Supabase
--    `payment-proofs`, jamais public). Le fichier n'est pas stocké en base :
--    seul le chemin, le type, la taille et l'empreinte SHA-256 sont persistés.
-- 2) `admin_actions` journalise QUI a fait quoi, quand, sur quel objet et avec
--    quel résultat. `actor` est l'email opérateur (jeton de session signé) ou
--    `admin-password` pour le secours CLI. Aucun secret ni clé n'y est écrit.

ALTER TABLE purchase_orders
  ADD COLUMN IF NOT EXISTS proof_object_path text,
  ADD COLUMN IF NOT EXISTS proof_content_type text,
  ADD COLUMN IF NOT EXISTS proof_size integer,
  ADD COLUMN IF NOT EXISTS proof_uploaded_at timestamptz;

CREATE TABLE IF NOT EXISTS admin_actions (
  id bigserial PRIMARY KEY,
  actor text NOT NULL CHECK (char_length(actor) BETWEEN 1 AND 320),
  action text NOT NULL CHECK (char_length(action) BETWEEN 1 AND 120),
  object_type text NOT NULL CHECK (char_length(object_type) BETWEEN 1 AND 80),
  object_id text NOT NULL CHECK (char_length(object_id) BETWEEN 1 AND 200),
  result text NOT NULL CHECK (result IN ('success', 'error')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS admin_actions_created_idx
  ON admin_actions (created_at DESC);

CREATE INDEX IF NOT EXISTS admin_actions_object_idx
  ON admin_actions (object_type, object_id, created_at DESC);

COMMENT ON TABLE admin_actions IS
  'Journal d''audit nominatif du back-office : acteur, action, objet, résultat, date.';
COMMENT ON COLUMN purchase_orders.proof_object_path IS
  'Chemin privé de la preuve dans le bucket payment-proofs ; jamais exposé au client.';
