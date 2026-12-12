-- Notifikasi pengumuman membuka halaman pengumuman (gambar + isi lengkap).
CREATE OR REPLACE FUNCTION publish_announcement(p_id uuid) RETURNS int
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE a announcements; n int;
BEGIN
  SELECT * INTO a FROM announcements WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR a.status NOT IN ('draft', 'scheduled') THEN RETURN 0; END IF;
  UPDATE announcements SET status = 'published', publish_at = now() WHERE id = p_id;
  INSERT INTO notifications (member_id, category, title, body, link_path, source_type, source_id,
                             dedupe_key, want_push, push_after)
  SELECT t.member_id, 'announcement', a.title, a.body, '/pengumuman/' || a.id, 'announcement', a.id,
         'announcement:' || a.id,
         a.send_push AND COALESCE((m.notif_prefs->>'announcement')::boolean, true), now()
    FROM target_members(a.target) t
    JOIN members m ON m.id = t.member_id
  ON CONFLICT (member_id, dedupe_key) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

REVOKE ALL ON FUNCTION publish_announcement(uuid) FROM PUBLIC, anon, authenticated;

UPDATE notifications SET link_path = '/pengumuman/' || source_id
 WHERE source_type = 'announcement' AND link_path IS NULL AND source_id IS NOT NULL;
