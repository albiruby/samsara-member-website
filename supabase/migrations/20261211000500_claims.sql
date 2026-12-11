-- =====================================================================
-- Klaim & kunjungan (layar scan staff)
-- - Token QR sekali pakai: qr_token_uses (device_id, time_step).
-- - claim_benefit: satu transaksi, mengunci assignment (aman bila dua staff
--   scan bersamaan), memeriksa semua aturan, dan SELALU menulis usage_logs
--   (sukses atau ditolak beserta kode alasannya).
-- - cancel_usage: admin outlet dalam 15 menit, setelah itu hanya superadmin.
-- Semua waktu dihitung di Asia/Jakarta dari jam server.
-- =====================================================================

CREATE INDEX member_devices_active ON member_devices (member_id) WHERE revoked_at IS NULL;
ALTER TABLE member_devices ADD COLUMN last_seen_at timestamptz;

-- true = token baru dipakai sekarang; false = sudah pernah dipakai.
CREATE FUNCTION use_qr_token(p_device uuid, p_step bigint) RETURNS boolean
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  INSERT INTO qr_token_uses (device_id, time_step) VALUES (p_device, p_step);
  UPDATE member_devices SET last_seen_at = now() WHERE id = p_device;
  RETURN true;
EXCEPTION WHEN unique_violation THEN
  RETURN false;
END $$;

-- Catat penolakan sebelum assignment diketahui (QR kedaluwarsa/dipakai ulang, member diblokir, ...).
CREATE FUNCTION log_rejection(p_member uuid, p_outlet uuid, p_staff uuid, p_code text, p_kind usage_kind DEFAULT 'claim')
RETURNS uuid LANGUAGE sql SET search_path = public AS $$
  INSERT INTO usage_logs (member_id, outlet_id, staff_id, kind, result, reject_code, local_date)
  VALUES (p_member, p_outlet, p_staff, p_kind, 'rejected', p_code, wib_today())
  RETURNING id;
$$;

-- Hasil: {"ok":bool, "code":text|null, "log_id":uuid, "today":int, "total":int}
CREATE FUNCTION claim_benefit(p_member uuid, p_assignment uuid, p_block uuid, p_menu uuid, p_outlet uuid, p_staff uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  a assignments; m members; blk benefit_blocks; p jsonb;
  local_ts timestamp := now() AT TIME ZONE 'Asia/Jakarta';
  today date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  code text; n_today int; n_total int; log_id uuid;
BEGIN
  -- Kunci assignment: klaim bersamaan untuk paket yang sama menunggu giliran.
  SELECT * INTO a FROM assignments WHERE id = p_assignment AND member_id = p_member FOR UPDATE;
  SELECT * INTO m FROM members WHERE id = p_member;
  SELECT * INTO blk FROM benefit_blocks WHERE id = p_block;
  p := blk.params;

  IF a.id IS NULL OR blk.id IS NULL OR blk.package_version_id <> a.package_version_id OR blk.type <> 'claim_quota' THEN
    code := 'NOT_COVERED';
  ELSIF m.account_status = 'blocked' THEN code := 'MEMBER_BLOCKED';
  ELSIF m.membership_valid_until IS NOT NULL AND m.membership_valid_until < today THEN code := 'MEMBERSHIP_EXPIRED';
  ELSIF NOT EXISTS (SELECT 1 FROM package_versions v WHERE v.id = a.package_version_id AND p_outlet = ANY (v.outlet_ids)) THEN
    code := 'OUTLET_NOT_COVERED';
  ELSIF a.status = 'scheduled' OR a.start_date > today THEN code := 'NOT_STARTED';
  ELSIF a.status <> 'active' OR (a.end_date IS NOT NULL AND a.end_date < today) THEN code := 'EXPIRED';
  ELSIF p_menu IS NULL OR NOT EXISTS (
          SELECT 1 FROM benefit_block_menu_items bm JOIN menu_items mi ON mi.id = bm.menu_item_id
           WHERE bm.block_id = p_block AND bm.menu_item_id = p_menu AND mi.is_active AND mi.outlet_id = p_outlet) THEN
    code := 'MENU_NOT_INCLUDED';
  ELSIF NOT (EXTRACT(dow FROM local_ts)::int IN (SELECT jsonb_array_elements_text(p->'days')::int)) THEN
    code := 'NOT_ALLOWED_DAY';
  ELSIF COALESCE((p->>'block_public_holidays')::boolean, false) AND EXISTS (SELECT 1 FROM public_holidays WHERE holiday_date = today) THEN
    code := 'HOLIDAY';
  ELSIF p->>'time_from' IS NOT NULL AND (local_ts::time < (p->>'time_from')::time OR local_ts::time >= (p->>'time_to')::time) THEN
    code := 'OUTSIDE_HOURS';
  END IF;

  SELECT count(*) FILTER (WHERE local_date = today), count(*) INTO n_today, n_total
    FROM usage_logs
   WHERE assignment_id = p_assignment AND block_id = p_block AND result = 'success' AND cancelled_at IS NULL;

  IF code IS NULL AND n_today >= (p->>'max_per_day')::int THEN code := 'DAILY_LIMIT'; END IF;
  IF code IS NULL AND p->>'max_total' IS NOT NULL AND n_total >= (p->>'max_total')::int THEN code := 'TOTAL_LIMIT'; END IF;

  INSERT INTO usage_logs (assignment_id, member_id, block_id, outlet_id, staff_id, kind, result, reject_code,
                          menu_item_id, local_date, block_snapshot)
  VALUES (a.id, p_member, blk.id, p_outlet, p_staff, 'claim',
          CASE WHEN code IS NULL THEN 'success' ELSE 'rejected' END::usage_result, code,
          (SELECT id FROM menu_items WHERE id = p_menu), today, CASE WHEN blk.id IS NULL THEN NULL ELSE jsonb_build_object('type', blk.type, 'params', blk.params) END)
  RETURNING id INTO log_id;

  IF code IS NULL THEN n_today := n_today + 1; n_total := n_total + 1; END IF;
  RETURN jsonb_build_object('ok', code IS NULL, 'code', code, 'log_id', log_id, 'today', n_today, 'total', n_total);
END $$;

-- Kunjungan (paket diskon/privilege): dicatat untuk laporan, tanpa kuota.
CREATE FUNCTION record_visit(p_member uuid, p_assignment uuid, p_outlet uuid, p_staff uuid, p_receipt text, p_amount bigint)
RETURNS uuid LANGUAGE plpgsql SET search_path = public AS $$
DECLARE log_id uuid;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM assignments a JOIN package_versions v ON v.id = a.package_version_id
     WHERE a.id = p_assignment AND a.member_id = p_member AND a.status = 'active' AND p_outlet = ANY (v.outlet_ids)
  ) THEN RAISE EXCEPTION 'CLAIM: Paket ini tidak berlaku di outlet ini.'; END IF;
  INSERT INTO usage_logs (assignment_id, member_id, outlet_id, staff_id, kind, result, esb_receipt_no, bill_amount_idr, local_date)
  VALUES (p_assignment, p_member, p_outlet, p_staff, 'visit', 'success', NULLIF(trim(p_receipt), ''), p_amount, wib_today())
  RETURNING id INTO log_id;
  RETURN log_id;
END $$;

-- Batalkan klaim/kunjungan: tidak dihapus, kuota hari itu kembali.
CREATE FUNCTION cancel_usage(p_log uuid, p_staff uuid, p_reason text) RETURNS void
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE l usage_logs; s staff_accounts;
BEGIN
  SELECT * INTO l FROM usage_logs WHERE id = p_log FOR UPDATE;
  SELECT * INTO s FROM staff_accounts WHERE id = p_staff AND status = 'active';
  IF l.id IS NULL OR l.result <> 'success' OR l.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'CLAIM: Catatan ini tidak bisa dibatalkan.'; END IF;
  IF coalesce(trim(p_reason), '') = '' THEN RAISE EXCEPTION 'CLAIM: Isi alasan pembatalan.'; END IF;
  IF s.role = 'staff' OR s.id IS NULL THEN RAISE EXCEPTION 'CLAIM: Pembatalan hanya oleh admin outlet atau superadmin.'; END IF;
  IF s.role = 'admin' AND (s.outlet_id <> l.outlet_id OR l.created_at < now() - interval '15 minutes') THEN
    RAISE EXCEPTION 'CLAIM: Lewat 15 menit. Minta superadmin membatalkan.';
  END IF;
  UPDATE usage_logs SET cancelled_at = now(), cancelled_by = p_staff, cancel_reason = trim(p_reason) WHERE id = p_log;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'use_qr_token(uuid,bigint)', 'log_rejection(uuid,uuid,uuid,text,usage_kind)',
    'claim_benefit(uuid,uuid,uuid,uuid,uuid,uuid)', 'record_visit(uuid,uuid,uuid,uuid,text,bigint)',
    'cancel_usage(uuid,uuid,text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
END $$;
