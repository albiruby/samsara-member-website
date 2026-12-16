-- =====================================================================
-- Alasan penolakan yang jujur untuk paket yang dibatalkan atau diakhiri.
-- Sebelumnya claim_benefit memakai kode EXPIRED ("Masa paket sudah habis")
-- untuk semua status selain active, dan record_visit selalu menyebut
-- "tidak berlaku di outlet ini". Sekarang:
--   cancelled -> CANCELLED, ended -> ENDED (claim_benefit)
--   record_visit menyebut dibatalkan / diakhiri / masa habis / beda outlet.
-- Aturan lain tidak berubah. CREATE OR REPLACE mempertahankan hak akses.
-- =====================================================================

CREATE OR REPLACE FUNCTION claim_benefit(p_member uuid, p_assignment uuid, p_block uuid, p_menu uuid, p_outlet uuid, p_staff uuid)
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
  ELSIF a.status = 'cancelled' THEN code := 'CANCELLED';
  ELSIF a.status = 'ended' THEN code := 'ENDED';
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

CREATE OR REPLACE FUNCTION record_visit(p_member uuid, p_assignment uuid, p_outlet uuid, p_staff uuid, p_receipt text, p_amount bigint)
RETURNS uuid LANGUAGE plpgsql SET search_path = public AS $$
DECLARE log_id uuid; a assignments;
BEGIN
  SELECT * INTO a FROM assignments WHERE id = p_assignment AND member_id = p_member;
  IF a.id IS NULL THEN RAISE EXCEPTION 'CLAIM: Paket ini tidak berlaku di outlet ini.'; END IF;
  IF a.status = 'cancelled' THEN RAISE EXCEPTION 'CLAIM: Paket ini sudah dibatalkan.'; END IF;
  IF a.status = 'ended' THEN RAISE EXCEPTION 'CLAIM: Paket ini sudah diakhiri admin.'; END IF;
  IF a.status <> 'active' THEN RAISE EXCEPTION 'CLAIM: Masa paket sudah habis.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM package_versions v WHERE v.id = a.package_version_id AND p_outlet = ANY (v.outlet_ids))
    THEN RAISE EXCEPTION 'CLAIM: Paket ini tidak berlaku di outlet ini.'; END IF;
  INSERT INTO usage_logs (assignment_id, member_id, outlet_id, staff_id, kind, result, esb_receipt_no, bill_amount_idr, local_date)
  VALUES (p_assignment, p_member, p_outlet, p_staff, 'visit', 'success', NULLIF(trim(p_receipt), ''), p_amount, wib_today())
  RETURNING id INTO log_id;
  RETURN log_id;
END $$;
