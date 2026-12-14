-- Scan QR dari HP sebagai kamera tambahan untuk sesi admin di desktop.
-- HP tidak login dan tidak menerima data member: ia hanya mengirim isi QR
-- lewat token pairing singkat. Semua lookup dan klaim tetap dijalankan sesi
-- admin di desktop, jadi peran dan batas outlet tidak berubah.

CREATE TABLE scan_pairings (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id    uuid NOT NULL REFERENCES staff_accounts(id) ON DELETE CASCADE,
  outlet_id   uuid NOT NULL REFERENCES outlets(id),
  token_hash  text NOT NULL UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz
);

CREATE INDEX scan_pairings_staff ON scan_pairings (staff_id) WHERE revoked_at IS NULL;

CREATE TABLE scan_pairing_payloads (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pairing_id  uuid NOT NULL REFERENCES scan_pairings(id) ON DELETE CASCADE,
  payload     text NOT NULL CHECK (char_length(payload) BETWEEN 10 AND 1024),
  created_at  timestamptz NOT NULL DEFAULT now(),
  consumed_at timestamptz
);

-- Antrean per pairing; yang sudah diambil desktop tidak pernah dikirim ulang.
CREATE INDEX scan_pairing_payloads_pending
  ON scan_pairing_payloads (pairing_id, created_at) WHERE consumed_at IS NULL;

-- Ambil satu QR yang belum diproses, atomik (dua polling bersamaan tidak
-- mendapat payload yang sama).
CREATE FUNCTION take_scan_payload(p_pairing uuid) RETURNS text
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.scan_pairing_payloads SET consumed_at = now()
   WHERE id = (
     SELECT id FROM public.scan_pairing_payloads
      WHERE pairing_id = p_pairing AND consumed_at IS NULL
      ORDER BY created_at
      FOR UPDATE SKIP LOCKED
      LIMIT 1
   )
  RETURNING payload;
$$;

REVOKE ALL ON FUNCTION public.take_scan_payload(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.take_scan_payload(uuid) TO service_role;

ALTER TABLE scan_pairings ENABLE ROW LEVEL SECURITY;
ALTER TABLE scan_pairing_payloads ENABLE ROW LEVEL SECURITY;

-- Tanpa policy: hanya service role (server action) yang boleh menyentuh tabel.
REVOKE ALL ON TABLE scan_pairings FROM anon, authenticated;
REVOKE ALL ON TABLE scan_pairing_payloads FROM anon, authenticated;
GRANT ALL ON TABLE scan_pairings TO service_role;
GRANT ALL ON TABLE scan_pairing_payloads TO service_role;

-- 03:15 WIB: pairing dan payload lama dibuang; token mentahnya sudah tidak ada.
SELECT cron.schedule('scan-pairing-cleanup', '15 20 * * *', $$
  DELETE FROM scan_pairings WHERE expires_at < now() - interval '7 days';
$$);
