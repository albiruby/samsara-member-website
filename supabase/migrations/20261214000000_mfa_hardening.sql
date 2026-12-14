-- Pengerasan 2FA akun tim:
-- 1) Percobaan kode authenticator ikut dicatat di login_guards (namespace baru 'totp').
-- 2) Kode pemulihan sekali pakai untuk keadaan HP hilang.

ALTER TABLE login_guards DROP CONSTRAINT login_guards_subject_kind_check;
ALTER TABLE login_guards ADD CONSTRAINT login_guards_subject_kind_check
  CHECK (subject_kind IN ('member', 'staff', 'totp'));

-- Satu set kode pemulihan per akun. Database hanya menyimpan hash + pepper
-- (dihitung di server), kode asli hanya tampil sekali setelah enroll/rotasi.
CREATE TABLE staff_recovery_codes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id   uuid NOT NULL REFERENCES staff_accounts(id) ON DELETE CASCADE,
  code_hash  text NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX staff_recovery_codes_hash ON staff_recovery_codes (staff_id, code_hash);
CREATE INDEX staff_recovery_codes_open ON staff_recovery_codes (staff_id) WHERE used_at IS NULL;

ALTER TABLE staff_recovery_codes ENABLE ROW LEVEL SECURITY;
-- Tanpa policy: hanya service role (server action) yang boleh menyentuh tabel ini.
REVOKE ALL ON TABLE staff_recovery_codes FROM anon, authenticated;
GRANT ALL ON TABLE staff_recovery_codes TO service_role;
