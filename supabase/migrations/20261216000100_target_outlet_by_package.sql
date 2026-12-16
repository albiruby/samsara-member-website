-- Pengumuman untuk outlet tertentu sampai ke member yang memegang paket aktif di
-- outlet itu, bukan member yang kebetulan diundang outlet itu (akun member global).
CREATE OR REPLACE FUNCTION target_members(p_target jsonb) RETURNS TABLE (member_id uuid)
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH t AS (
    SELECT COALESCE((p_target->>'all')::boolean, false) AS all_members,
           ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_target->'outlet_ids', '[]'))::uuid) AS outlet_ids,
           ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_target->'package_ids', '[]'))::uuid) AS package_ids,
           ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_target->'member_ids', '[]'))::uuid) AS member_ids
  )
  SELECT m.id
    FROM members m, t
   WHERE m.account_status = 'active' AND m.activated_at IS NOT NULL
     AND (
       t.all_members
       OR m.id = ANY (t.member_ids)
       OR EXISTS (SELECT 1 FROM assignments a
                   WHERE a.member_id = m.id AND a.status = 'active'
                     AND (a.package_id = ANY (t.package_ids) OR a.assigned_outlet_id = ANY (t.outlet_ids)))
     )
$$;
