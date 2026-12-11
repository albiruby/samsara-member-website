-- =====================================================================
-- Assign paket + pembayaran manual
-- - assign_package: satu transaksi (pembayaran + assignment), mengunci baris
--   member supaya dua admin tidak meng-assign paket yang sama bersamaan.
-- - Paket yang sama tidak boleh tumpang tindih tanggalnya; perpanjangan
--   dibuat 'scheduled' mulai sehari setelah yang berjalan berakhir.
-- - Bukti transfer di bucket privat payment-proofs (hanya server).
-- =====================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('payment-proofs', 'payment-proofs', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
ON CONFLICT (id) DO NOTHING;

CREATE FUNCTION wib_today() RETURNS date
LANGUAGE sql STABLE SET search_path = public AS $$ SELECT (now() AT TIME ZONE 'Asia/Jakarta')::date $$;

-- p_payment: {method, amount_idr, amount_note, esb_receipt_no, paid_on, proof_path}
-- Mengembalikan id assignment. Pesan error diawali "ASSIGN:" untuk ditampilkan ke admin.
CREATE FUNCTION assign_package(
  p_member uuid, p_package uuid, p_outlet uuid, p_start date, p_end date, p_staff uuid, p_payment jsonb
) RETURNS uuid
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  pkg packages; ver package_versions; pay_id uuid; asg_id uuid; m text;
BEGIN
  PERFORM 1 FROM members WHERE id = p_member AND account_status = 'active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ASSIGN: Member tidak aktif.'; END IF;

  SELECT * INTO pkg FROM packages WHERE id = p_package AND status = 'active';
  IF NOT FOUND THEN RAISE EXCEPTION 'ASSIGN: Paket tidak aktif.'; END IF;
  SELECT * INTO ver FROM package_versions WHERE id = pkg.current_version_id;
  IF NOT (p_outlet = ANY (ver.outlet_ids)) THEN RAISE EXCEPTION 'ASSIGN: Paket ini tidak berlaku di outlet tersebut.'; END IF;
  IF p_end IS NOT NULL AND p_end < p_start THEN RAISE EXCEPTION 'ASSIGN: Tanggal akhir sebelum tanggal mulai.'; END IF;
  IF p_start < wib_today() THEN RAISE EXCEPTION 'ASSIGN: Tanggal mulai tidak boleh di masa lalu.'; END IF;

  IF EXISTS (
    SELECT 1 FROM assignments a
     WHERE a.member_id = p_member AND a.package_id = p_package AND a.status IN ('active', 'scheduled')
       AND daterange(a.start_date, a.end_date, '[]') && daterange(p_start, p_end, '[]')
  ) THEN
    RAISE EXCEPTION 'ASSIGN: Member sudah punya paket ini di rentang tanggal tersebut.';
  END IF;

  m := p_payment->>'method';
  INSERT INTO payments (member_id, outlet_id, method, esb_receipt_no, amount_idr, amount_note, paid_on, proof_path, status, recorded_by)
  VALUES (
    p_member, p_outlet, m::payment_method,
    NULLIF(p_payment->>'esb_receipt_no', ''),
    (p_payment->>'amount_idr')::bigint,
    NULLIF(p_payment->>'amount_note', ''),
    (p_payment->>'paid_on')::date,
    NULLIF(p_payment->>'proof_path', ''),
    CASE WHEN m = 'bank_transfer' THEN 'awaiting_verification' ELSE 'paid' END::payment_status,
    p_staff
  ) RETURNING id INTO pay_id;

  INSERT INTO assignments (member_id, package_id, package_version_id, assigned_outlet_id, payment_id, price_idr,
                           start_date, end_date, status, assigned_by)
  VALUES (p_member, p_package, ver.id, p_outlet, pay_id, ver.price_idr, p_start, p_end,
          CASE WHEN p_start <= wib_today() THEN 'active' ELSE 'scheduled' END::assignment_status, p_staff)
  RETURNING id INTO asg_id;
  RETURN asg_id;
EXCEPTION
  WHEN unique_violation THEN
    IF SQLERRM LIKE '%receipt_once%' THEN RAISE EXCEPTION 'ASSIGN: Nomor struk ini sudah dipakai di outlet ini.'; END IF;
    RAISE EXCEPTION 'ASSIGN: Member sudah punya paket ini yang aktif.';
  WHEN check_violation THEN
    RAISE EXCEPTION 'ASSIGN: Data pembayaran belum lengkap (nomor struk / bukti transfer).';
END $$;

-- Akhiri paket aktif atau batalkan paket terjadwal (superadmin, alasan wajib).
CREATE FUNCTION close_assignment(p_assignment uuid, p_staff uuid, p_reason text) RETURNS assignment_status
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE a assignments; next_status assignment_status;
BEGIN
  SELECT * INTO a FROM assignments WHERE id = p_assignment FOR UPDATE;
  IF NOT FOUND OR a.status NOT IN ('active', 'scheduled') THEN RAISE EXCEPTION 'ASSIGN: Paket ini sudah tidak berjalan.'; END IF;
  IF coalesce(trim(p_reason), '') = '' THEN RAISE EXCEPTION 'ASSIGN: Isi alasan.'; END IF;
  next_status := CASE WHEN a.status = 'active' THEN 'ended' ELSE 'cancelled' END;
  UPDATE assignments
     SET status = next_status, closed_at = now(), closed_by = p_staff, close_reason = trim(p_reason),
         end_date = CASE WHEN a.status = 'active' THEN LEAST(coalesce(a.end_date, wib_today()), wib_today()) ELSE a.end_date END
   WHERE id = p_assignment;
  RETURN next_status;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'wib_today()', 'assign_package(uuid,uuid,uuid,date,date,uuid,jsonb)', 'close_assignment(uuid,uuid,text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
END $$;
