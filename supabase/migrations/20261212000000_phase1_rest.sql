-- =====================================================================
-- Sisa fase 1: tim & perangkat kasir, reset PIN, pengumuman, event,
-- laporan, pengaturan.
-- Semua fungsi hanya dipanggil server (secret key); EXECUTE dicabut dari
-- PUBLIC/anon/authenticated di akhir file.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Sesi login
-- ---------------------------------------------------------------------
-- Mencabut semua sesi Supabase Auth satu user: reset PIN, "keluar dari semua
-- perangkat", akun dinonaktifkan. SECURITY DEFINER karena skema auth.
CREATE FUNCTION revoke_auth_sessions(p_user uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM auth.sessions WHERE user_id = p_user;
$$;

-- ---------------------------------------------------------------------
-- Perangkat kasir: satu shift terbuka per perangkat
-- ---------------------------------------------------------------------
CREATE UNIQUE INDEX one_open_shift ON device_shifts (device_id) WHERE ended_at IS NULL;
CREATE INDEX outlet_devices_outlet ON outlet_devices (outlet_id) WHERE revoked_at IS NULL;

-- ---------------------------------------------------------------------
-- Target segmen (event & pengumuman)
-- target: {"all":true} atau gabungan {"outlet_ids":[], "package_ids":[], "member_ids":[]}.
-- Gabungan = member yang cocok dengan SALAH SATU filter. Hanya member aktif
-- yang sudah aktivasi (yang bisa membuka aplikasi).
-- ---------------------------------------------------------------------
CREATE FUNCTION target_members(p_target jsonb) RETURNS TABLE (member_id uuid)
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
       OR m.invited_outlet_id = ANY (t.outlet_ids)
       OR EXISTS (SELECT 1 FROM assignments a
                   WHERE a.member_id = m.id AND a.status = 'active'
                     AND (a.package_id = ANY (t.package_ids) OR a.assigned_outlet_id = ANY (t.outlet_ids)))
     )
$$;

-- ---------------------------------------------------------------------
-- Pengumuman: terbit -> satu baris inbox per member target
-- ---------------------------------------------------------------------
CREATE FUNCTION publish_announcement(p_id uuid) RETURNS int
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE a announcements; n int;
BEGIN
  SELECT * INTO a FROM announcements WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR a.status NOT IN ('draft', 'scheduled') THEN RETURN 0; END IF;
  UPDATE announcements SET status = 'published', publish_at = now() WHERE id = p_id;
  INSERT INTO notifications (member_id, category, title, body, link_path, source_type, source_id,
                             dedupe_key, want_push, push_after)
  SELECT t.member_id, 'announcement', a.title, a.body, NULL, 'announcement', a.id,
         'announcement:' || a.id,
         a.send_push AND COALESCE((m.notif_prefs->>'announcement')::boolean, true), now()
    FROM target_members(a.target) t
    JOIN members m ON m.id = t.member_id
  ON CONFLICT (member_id, dedupe_key) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- Pengumuman terjadwal diterbitkan tiap 5 menit.
SELECT cron.schedule('announcements-publish', '*/5 * * * *', $$
  SELECT publish_announcement(id) FROM announcements
   WHERE status = 'scheduled' AND publish_at <= now();
$$);

-- ---------------------------------------------------------------------
-- Event
-- ---------------------------------------------------------------------
-- Publikasi: daftar undangan dibekukan dari target + undangan masuk inbox.
CREATE FUNCTION event_publish(p_event uuid) RETURNS int
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE e events; n int;
BEGIN
  SELECT * INTO e FROM events WHERE id = p_event FOR UPDATE;
  IF NOT FOUND OR e.status <> 'draft' THEN RAISE EXCEPTION 'EVENT: Event ini sudah dipublikasikan atau dibatalkan.'; END IF;
  IF e.rsvp_deadline <= now() THEN RAISE EXCEPTION 'EVENT: Batas RSVP sudah lewat. Ubah tanggalnya dulu.'; END IF;
  UPDATE events SET status = 'published', published_at = now() WHERE id = p_event;
  INSERT INTO event_invitations (event_id, member_id, source)
  SELECT p_event, t.member_id, 'target' FROM target_members(e.target) t
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO notifications (member_id, category, title, body, link_path, source_type, source_id,
                             dedupe_key, want_push, push_after)
  SELECT i.member_id, 'event', 'Undangan: ' || e.title,
         'Kamu diundang. Konfirmasi kehadiran sebelum batas RSVP, kursi terbatas.',
         '/undangan/' || e.id, 'event', e.id, 'event:invite:' || e.id,
         COALESCE((m.notif_prefs->>'event')::boolean, true), now()
    FROM event_invitations i JOIN members m ON m.id = i.member_id
   WHERE i.event_id = p_event
  ON CONFLICT (member_id, dedupe_key) DO NOTHING;
  RETURN n;
END $$;

-- Member yang membuka link event yang disalin superadmin ikut diundang.
CREATE FUNCTION event_join_by_link(p_event uuid, p_member uuid) RETURNS boolean
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  PERFORM 1 FROM events WHERE id = p_event AND status = 'published' AND ends_at > now();
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM members WHERE id = p_member AND account_status = 'active';
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO event_invitations (event_id, member_id, source) VALUES (p_event, p_member, 'link')
  ON CONFLICT DO NOTHING;
  RETURN true;
END $$;

-- Kursi terpakai = yang hadir + tamunya.
CREATE FUNCTION event_seats_used(p_event uuid) RETURNS int
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT COALESCE(sum(1 + guests), 0)::int FROM event_rsvps WHERE event_id = p_event AND response = 'going'
$$;

-- Naikkan daftar tunggu (urut waktu daftar) selama kursi cukup, sampai
-- waitlist_cutoff_hours sebelum acara. Dipanggil di dalam transaksi yang
-- sudah mengunci baris event.
CREATE FUNCTION event_promote(p_event uuid) RETURNS void
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE e events; used int; r record;
BEGIN
  SELECT * INTO e FROM events WHERE id = p_event;
  IF e.status <> 'published' OR now() > e.starts_at - make_interval(hours => e.waitlist_cutoff_hours) THEN RETURN; END IF;
  used := event_seats_used(p_event);
  FOR r IN SELECT member_id, guests FROM event_rsvps
            WHERE event_id = p_event AND response = 'waitlisted' ORDER BY waitlisted_at LOOP
    EXIT WHEN used + 1 + r.guests > e.seat_quota;   -- urutan tetap adil, tidak dilompati
    UPDATE event_rsvps SET response = 'going', promoted_at = now()
     WHERE event_id = p_event AND member_id = r.member_id;
    used := used + 1 + r.guests;
    INSERT INTO notifications (member_id, category, title, body, link_path, source_type, source_id,
                               dedupe_key, want_push, push_after)
    VALUES (r.member_id, 'event', 'Kamu dapat kursi: ' || e.title,
            'Ada yang batal, jadi kamu naik dari daftar tunggu. Tunjukkan QR member saat datang.',
            '/undangan/' || e.id, 'event', e.id, 'event:promoted:' || e.id, true, now())
    ON CONFLICT (member_id, dedupe_key) DO NOTHING;
  END LOOP;
END $$;

-- RSVP hadir / tidak hadir. Bisa diubah sampai batas RSVP.
-- Kursi penuh -> daftar tunggu. Mengembalikan {response, position}.
CREATE FUNCTION event_rsvp(p_event uuid, p_member uuid, p_going boolean, p_guests int) RETURNS jsonb
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE e events; cur event_rsvps; resp rsvp_response; pos int; others int;
BEGIN
  SELECT * INTO e FROM events WHERE id = p_event FOR UPDATE;
  IF NOT FOUND OR e.status <> 'published' THEN RAISE EXCEPTION 'RSVP: Event ini tidak tersedia.'; END IF;
  IF now() > e.rsvp_deadline THEN RAISE EXCEPTION 'RSVP: Batas konfirmasi sudah lewat.'; END IF;
  PERFORM 1 FROM event_invitations WHERE event_id = p_event AND member_id = p_member;
  IF NOT FOUND THEN RAISE EXCEPTION 'RSVP: Kamu tidak ada di daftar undangan event ini.'; END IF;
  IF p_guests < 0 OR p_guests > e.guests_allowed THEN RAISE EXCEPTION 'RSVP: Jumlah tamu melebihi batas event.'; END IF;
  SELECT * INTO cur FROM event_rsvps WHERE event_id = p_event AND member_id = p_member;

  IF NOT p_going THEN
    INSERT INTO event_rsvps (event_id, member_id, response, guests) VALUES (p_event, p_member, 'not_going', 0)
    ON CONFLICT (event_id, member_id) DO UPDATE
      SET response = 'not_going', guests = 0, responded_at = now(), waitlisted_at = NULL, promoted_at = NULL;
    IF cur.response = 'going' THEN PERFORM event_promote(p_event); END IF;
    RETURN jsonb_build_object('response', 'not_going');
  END IF;

  SELECT COALESCE(sum(1 + guests), 0) INTO others FROM event_rsvps
   WHERE event_id = p_event AND response = 'going' AND member_id <> p_member;
  resp := CASE WHEN others + 1 + p_guests <= e.seat_quota THEN 'going' ELSE 'waitlisted' END;

  IF resp = 'waitlisted' AND cur.response = 'going' THEN
    RAISE EXCEPTION 'RSVP: Kursi tidak cukup untuk tamu tambahan. Kurangi jumlah tamu.';
  END IF;
  IF resp = 'waitlisted' AND now() > e.starts_at - make_interval(hours => e.waitlist_cutoff_hours) THEN
    RAISE EXCEPTION 'RSVP: Kursi sudah penuh dan daftar tunggu sudah ditutup.';
  END IF;

  INSERT INTO event_rsvps (event_id, member_id, response, guests, waitlisted_at)
  VALUES (p_event, p_member, resp, p_guests, CASE WHEN resp = 'waitlisted' THEN now() END)
  ON CONFLICT (event_id, member_id) DO UPDATE
    SET response = EXCLUDED.response, guests = EXCLUDED.guests, responded_at = now(),
        -- tetap di nomor antrean lama bila sudah di daftar tunggu
        waitlisted_at = CASE WHEN EXCLUDED.response = 'waitlisted'
                             THEN COALESCE(CASE WHEN event_rsvps.response = 'waitlisted' THEN event_rsvps.waitlisted_at END, now())
                             ELSE event_rsvps.waitlisted_at END;

  IF cur.response = 'going' AND p_guests < cur.guests THEN PERFORM event_promote(p_event); END IF;

  IF resp = 'waitlisted' THEN
    SELECT count(*) INTO pos FROM event_rsvps
     WHERE event_id = p_event AND response = 'waitlisted'
       AND waitlisted_at <= (SELECT waitlisted_at FROM event_rsvps WHERE event_id = p_event AND member_id = p_member);
  END IF;
  RETURN jsonb_build_object('response', resp, 'position', pos);
END $$;

-- Kuota kursi diubah superadmin: daftar tunggu ikut naik bila kursi bertambah.
CREATE FUNCTION event_set_quota(p_event uuid, p_quota int) RETURNS void
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF p_quota < 1 THEN RAISE EXCEPTION 'EVENT: Kuota kursi minimal 1.'; END IF;
  PERFORM 1 FROM events WHERE id = p_event FOR UPDATE;
  UPDATE events SET seat_quota = p_quota WHERE id = p_event;
  PERFORM event_promote(p_event);
END $$;

-- Check-in di outlet event. RSVP hadir = 'rsvp', selain itu walk-in (tidak
-- memakai kursi). Dibuka 3 jam sebelum mulai sampai 2 jam setelah selesai.
CREATE FUNCTION event_checkin(p_event uuid, p_member uuid, p_staff uuid, p_guests int) RETURNS jsonb
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE e events; r event_rsvps; k attendance_kind;
BEGIN
  SELECT * INTO e FROM events WHERE id = p_event FOR UPDATE;
  IF NOT FOUND OR e.status <> 'published' THEN RAISE EXCEPTION 'CHECKIN: Event tidak aktif.'; END IF;
  IF now() < e.starts_at - interval '3 hours' THEN RAISE EXCEPTION 'CHECKIN: Check-in dibuka 3 jam sebelum acara.'; END IF;
  IF now() > e.ends_at + interval '2 hours' THEN RAISE EXCEPTION 'CHECKIN: Acara sudah selesai.'; END IF;
  PERFORM 1 FROM members WHERE id = p_member AND account_status = 'active';
  IF NOT FOUND THEN RAISE EXCEPTION 'CHECKIN: Member tidak aktif.'; END IF;
  IF EXISTS (SELECT 1 FROM event_attendance WHERE event_id = p_event AND member_id = p_member) THEN
    RAISE EXCEPTION 'CHECKIN: Member ini sudah check-in.';
  END IF;
  SELECT * INTO r FROM event_rsvps WHERE event_id = p_event AND member_id = p_member;
  k := CASE WHEN r.response = 'going' THEN 'rsvp' ELSE 'walk_in' END;
  IF p_guests < 0 OR p_guests > GREATEST(e.guests_allowed, COALESCE(r.guests, 0)) THEN
    RAISE EXCEPTION 'CHECKIN: Jumlah tamu melebihi batas event.';
  END IF;
  INSERT INTO event_attendance (event_id, member_id, kind, guests_arrived, checked_in_by)
  VALUES (p_event, p_member, k, p_guests, p_staff);
  RETURN jsonb_build_object('kind', k);
END $$;

-- Event dibatalkan: kabari yang sudah RSVP hadir / daftar tunggu.
CREATE FUNCTION event_cancel(p_event uuid) RETURNS void
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE e events;
BEGIN
  SELECT * INTO e FROM events WHERE id = p_event FOR UPDATE;
  IF NOT FOUND OR e.status NOT IN ('draft', 'published') THEN RAISE EXCEPTION 'EVENT: Event tidak bisa dibatalkan.'; END IF;
  UPDATE events SET status = 'cancelled' WHERE id = p_event;
  IF e.status = 'published' THEN
    INSERT INTO notifications (member_id, category, title, body, link_path, source_type, source_id,
                               dedupe_key, want_push, push_after)
    SELECT r.member_id, 'event', 'Dibatalkan: ' || e.title,
           'Mohon maaf, acara ini dibatalkan.', '/undangan/' || e.id, 'event', e.id, 'event:cancel:' || e.id, true, now()
      FROM event_rsvps r WHERE r.event_id = p_event AND r.response IN ('going', 'waitlisted')
    ON CONFLICT (member_id, dedupe_key) DO NOTHING;
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- Laporan
-- ---------------------------------------------------------------------
-- Rekap per tanggal (WIB) per outlet. p_outlet NULL = semua outlet.
CREATE FUNCTION report_daily(p_from date, p_to date, p_outlet uuid)
RETURNS TABLE (day date, outlet_id uuid, outlet text, claims int, visits int, rejected int, cancelled int, members int)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT u.local_date, o.id, o.name || COALESCE(' ' || o.city, ''),
         count(*) FILTER (WHERE u.kind = 'claim' AND u.result = 'success' AND u.cancelled_at IS NULL)::int,
         count(*) FILTER (WHERE u.kind = 'visit' AND u.result = 'success' AND u.cancelled_at IS NULL)::int,
         count(*) FILTER (WHERE u.result = 'rejected')::int,
         count(*) FILTER (WHERE u.cancelled_at IS NOT NULL)::int,
         count(DISTINCT u.member_id) FILTER (WHERE u.result = 'success' AND u.cancelled_at IS NULL)::int
    FROM usage_logs u JOIN outlets o ON o.id = u.outlet_id
   WHERE u.local_date BETWEEN p_from AND p_to AND (p_outlet IS NULL OR u.outlet_id = p_outlet)
   GROUP BY 1, 2, 3
   ORDER BY 1 DESC, 3
$$;

-- Klaim per menu dalam rentang tanggal.
CREATE FUNCTION report_menu(p_from date, p_to date, p_outlet uuid)
RETURNS TABLE (outlet text, menu text, claims int)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT o.name || COALESCE(' ' || o.city, ''), COALESCE(mi.name, '(tanpa menu)'), count(*)::int
    FROM usage_logs u JOIN outlets o ON o.id = u.outlet_id
    LEFT JOIN menu_items mi ON mi.id = u.menu_item_id
   WHERE u.kind = 'claim' AND u.result = 'success' AND u.cancelled_at IS NULL
     AND u.local_date BETWEEN p_from AND p_to AND (p_outlet IS NULL OR u.outlet_id = p_outlet)
   GROUP BY 1, 2
   ORDER BY 3 DESC
$$;

-- Ringkasan per event.
CREATE FUNCTION report_events(p_from date, p_to date)
RETURNS TABLE (event_id uuid, title text, outlet text, starts_at timestamptz, status event_status, seat_quota int,
               invited int, going int, going_seats int, waitlisted int, not_going int, attended int, walk_in int, guests_arrived int,
               feedback int)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT e.id, e.title, o.name || COALESCE(' ' || o.city, ''), e.starts_at, e.status, e.seat_quota,
         (SELECT count(*) FROM event_invitations i WHERE i.event_id = e.id)::int,
         (SELECT count(*) FROM event_rsvps r WHERE r.event_id = e.id AND r.response = 'going')::int,
         event_seats_used(e.id),
         (SELECT count(*) FROM event_rsvps r WHERE r.event_id = e.id AND r.response = 'waitlisted')::int,
         (SELECT count(*) FROM event_rsvps r WHERE r.event_id = e.id AND r.response = 'not_going')::int,
         (SELECT count(*) FROM event_attendance a WHERE a.event_id = e.id AND a.kind = 'rsvp')::int,
         (SELECT count(*) FROM event_attendance a WHERE a.event_id = e.id AND a.kind = 'walk_in')::int,
         (SELECT COALESCE(sum(guests_arrived), 0) FROM event_attendance a WHERE a.event_id = e.id)::int,
         (SELECT count(DISTINCT ea.member_id) FROM event_answers ea JOIN event_questions q ON q.id = ea.question_id
           WHERE q.event_id = e.id)::int
    FROM events e JOIN outlets o ON o.id = e.outlet_id
   WHERE (e.starts_at AT TIME ZONE 'Asia/Jakarta')::date BETWEEN p_from AND p_to
   ORDER BY e.starts_at DESC
$$;

-- ---------------------------------------------------------------------
-- Pengaturan awal (teks bisa diubah superadmin)
-- ---------------------------------------------------------------------
INSERT INTO app_settings (key, value) VALUES
  ('welcome_message', to_jsonb('Selamat datang di Samsara Membership. Tunjukkan kartu ini ke staff saat berkunjung.'::text)),
  ('privacy_policy', to_jsonb($pp$DRAF, menunggu teks resmi dari tim legal Samsara Group.

1. Data yang kami simpan
Nama, nomor HP, tanggal lahir dan email (bila diisi), riwayat paket, klaim, kunjungan, kehadiran event, dan masukan.

2. Untuk apa data dipakai
Mengenali kamu sebagai member, menjalankan benefit paket, mengirim undangan event dan pemberitahuan di aplikasi, serta menyusun laporan internal.

3. Di mana data disimpan
Di server Supabase dan Vercel di Singapura. Staff outlet hanya melihat nama dan paket, tidak melihat nomor HP atau tanggal lahir.

4. Pihak lain
Data tidak dijual. Bila nanti terhubung dengan sistem kasir ESB, data yang perlu untuk diskon di kasir ikut diproses ESB sebagai pemroses data.

5. Hak kamu
Kamu bisa meminta salinan, perbaikan, atau penghapusan data lewat admin outlet atau form masukan di aplikasi.

6. Lama penyimpanan
Menunggu keputusan Samsara Group.$pp$::text))
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------------
-- Hak eksekusi
-- ---------------------------------------------------------------------
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'revoke_auth_sessions(uuid)', 'target_members(jsonb)', 'publish_announcement(uuid)',
    'event_publish(uuid)', 'event_join_by_link(uuid,uuid)', 'event_seats_used(uuid)', 'event_promote(uuid)',
    'event_rsvp(uuid,uuid,boolean,integer)', 'event_set_quota(uuid,integer)',
    'event_checkin(uuid,uuid,uuid,integer)', 'event_cancel(uuid)',
    'report_daily(date,date,uuid)', 'report_menu(date,date,uuid)', 'report_events(date,date)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION revoke_auth_sessions(uuid) TO service_role;
