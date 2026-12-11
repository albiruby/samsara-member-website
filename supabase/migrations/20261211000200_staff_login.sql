-- Login akun tim (admin outlet, superadmin) di /admin.
-- Email login disimpan di staff_accounts supaya superadmin bisa membuat akun
-- dan mengirim link aktivasi; password dibuat sendiri oleh pemilik akun.
ALTER TABLE staff_accounts ADD COLUMN email text UNIQUE
  CHECK (email IS NULL OR email = lower(email));

-- Link aktivasi / reset password akun tim. Sekali pakai, hanya hash yang disimpan.
CREATE TABLE staff_tokens (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id    uuid NOT NULL REFERENCES staff_accounts(id),
  purpose     text NOT NULL CHECK (purpose IN ('setup', 'password_reset')),
  token_hash  text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  revoked_at  timestamptz,
  created_by  uuid REFERENCES staff_accounts(id),   -- NULL = dibuat lewat script (akun pertama)
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX staff_tokens_staff_idx ON staff_tokens (staff_id);
ALTER TABLE staff_tokens ENABLE ROW LEVEL SECURITY;
