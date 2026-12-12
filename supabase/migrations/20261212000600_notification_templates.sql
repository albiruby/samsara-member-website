-- Teks notifikasi otomatis bisa diubah superadmin di Pengaturan (app_settings).
-- Kunci: tpl_expiry_title, tpl_expiry_body ({hari} {paket} {nama}), tpl_event_title, tpl_event_body ({event} {nama}).
-- Kosong atau tidak ada = teks bawaan di bawah.
CREATE FUNCTION notif_text(p_key text, p_default text, p_vars jsonb) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = public AS $fn$
DECLARE t text; kv record;
BEGIN
  SELECT NULLIF(btrim(value #>> '{}'), '') INTO t FROM app_settings WHERE key = p_key;
  t := COALESCE(t, p_default);
  FOR kv IN SELECT * FROM jsonb_each_text(p_vars) LOOP
    t := replace(t, '{' || kv.key || '}', kv.value);
  END LOOP;
  RETURN t;
END $fn$;
REVOKE ALL ON FUNCTION notif_text(text, text, jsonb) FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('expiry-reminders', '0 1 * * *', $$
  INSERT INTO notifications (member_id, category, title, body, link_path,
                             source_type, source_id, dedupe_key, want_push, push_after)
  SELECT a.member_id, 'package',
         notif_text('tpl_expiry_title', 'Paket kamu habis {hari} hari lagi',
           jsonb_build_object('hari', a.end_date - d.today, 'paket', pk.name, 'nama', m.name)),
         notif_text('tpl_expiry_body', 'Perpanjang di outlet sebelum masa berlakunya berakhir.',
           jsonb_build_object('hari', a.end_date - d.today, 'paket', pk.name, 'nama', m.name)),
         '/paket/' || a.id, 'assignment', a.id,
         'expiry:H-' || (a.end_date - d.today) || ':' || a.id,
         COALESCE((m.notif_prefs->>'package')::boolean, true), now()
    FROM assignments a
    JOIN members m ON m.id = a.member_id
    JOIN packages pk ON pk.id = a.package_id
    CROSS JOIN (SELECT (now() AT TIME ZONE 'Asia/Jakarta')::date AS today) d
   WHERE a.status = 'active'
     AND a.end_date - d.today IN (5, 1)
  ON CONFLICT (member_id, dedupe_key) DO NOTHING;
$$);

SELECT cron.schedule('event-reminders', '0 3 * * *', $$
  INSERT INTO notifications (member_id, category, title, body, link_path,
                             source_type, source_id, dedupe_key, want_push, push_after)
  SELECT r.member_id, 'event',
         notif_text('tpl_event_title', 'Besok: {event}', jsonb_build_object('event', e.title, 'nama', m.name)),
         notif_text('tpl_event_body', 'Sampai jumpa besok. Tunjukkan QR kamu saat datang.', jsonb_build_object('event', e.title, 'nama', m.name)),
         '/undangan/' || e.id, 'event', e.id, 'event:H-1:' || e.id,
         COALESCE((m.notif_prefs->>'event')::boolean, true), now()
    FROM event_rsvps r
    JOIN events e  ON e.id = r.event_id
    JOIN members m ON m.id = r.member_id
   WHERE r.response = 'going' AND e.status = 'published'
     AND (e.starts_at AT TIME ZONE 'Asia/Jakarta')::date
       = (now() AT TIME ZONE 'Asia/Jakarta')::date + 1
  ON CONFLICT (member_id, dedupe_key) DO NOTHING;
$$);
