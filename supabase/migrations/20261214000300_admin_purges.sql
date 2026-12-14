-- Hapus permanen data admin yang aman.
--
-- Aturan yang sama seperti purge_member: riwayat keuangan dan operasional tidak
-- boleh hilang. Setiap fungsi menolak (RAISE EXCEPTION) bila masih ada data yang
-- menunjuk ke baris tersebut. Penghapusan child dilakukan lebih dulu karena
-- semua foreign key memakai NO ACTION.
--
-- Semua fungsi SECURITY DEFINER dan hanya boleh dipanggil service_role
-- (server action), tidak bisa dari browser dengan anon key.

-- Paket: hanya paket yang belum pernah di-assign dan belum punya pemakaian.
CREATE FUNCTION public.purge_package(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_name text;
BEGIN
  SELECT name INTO v_name FROM public.packages WHERE id = p_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.assignments a
    WHERE a.package_id = p_id
       OR a.package_version_id IN (SELECT id FROM public.package_versions WHERE package_id = p_id)
  ) THEN
    RAISE EXCEPTION 'PURGE: paket ini sudah pernah di-assign ke member. Arsipkan saja, jangan dihapus.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.usage_logs u
      JOIN public.benefit_blocks b ON b.id = u.block_id
      JOIN public.package_versions v ON v.id = b.package_version_id
    WHERE v.package_id = p_id
  ) THEN
    RAISE EXCEPTION 'PURGE: paket ini sudah punya riwayat pemakaian. Arsipkan saja, jangan dihapus.';
  END IF;
  -- Versi milik paket ini tidak boleh dipakai paket lain sebagai versi berjalan.
  IF EXISTS (
    SELECT 1 FROM public.packages
    WHERE id <> p_id
      AND current_version_id IN (SELECT id FROM public.package_versions WHERE package_id = p_id)
  ) THEN
    RAISE EXCEPTION 'PURGE: versi paket ini masih dipakai paket lain.';
  END IF;

  -- packages.current_version_id melingkar ke package_versions, jadi dilepas dulu.
  UPDATE public.packages SET current_version_id = NULL WHERE id = p_id;

  DELETE FROM public.benefit_block_menu_items
  WHERE block_id IN (
    SELECT b.id FROM public.benefit_blocks b
      JOIN public.package_versions v ON v.id = b.package_version_id
    WHERE v.package_id = p_id
  );
  DELETE FROM public.benefit_blocks
  WHERE package_version_id IN (SELECT id FROM public.package_versions WHERE package_id = p_id);
  DELETE FROM public.package_outlets WHERE package_id = p_id;
  DELETE FROM public.package_versions WHERE package_id = p_id;
  DELETE FROM public.packages WHERE id = p_id;
  RETURN v_name;
END $$;

REVOKE ALL ON FUNCTION public.purge_package(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_package(uuid) TO service_role;

-- Event: hanya draf atau batal, dan belum ada kehadiran.
CREATE FUNCTION public.purge_event(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_title text;
  v_status public.event_status;
BEGIN
  SELECT title, status INTO v_title, v_status FROM public.events WHERE id = p_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF v_status NOT IN ('draft', 'cancelled') THEN
    RAISE EXCEPTION 'PURGE: hanya event draf atau batal yang bisa dihapus.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.event_attendance WHERE event_id = p_id) THEN
    RAISE EXCEPTION 'PURGE: event ini sudah punya riwayat kehadiran. Batalkan saja, jangan dihapus.';
  END IF;

  DELETE FROM public.event_answers
  WHERE question_id IN (SELECT id FROM public.event_questions WHERE event_id = p_id);
  -- event_rsvps menunjuk event_invitations (event_id, member_id), jadi lebih dulu.
  DELETE FROM public.event_rsvps WHERE event_id = p_id;
  DELETE FROM public.event_attendance WHERE event_id = p_id;
  DELETE FROM public.event_questions WHERE event_id = p_id;
  DELETE FROM public.event_invitations WHERE event_id = p_id;
  DELETE FROM public.notifications WHERE source_type = 'event' AND source_id = p_id;
  DELETE FROM public.events WHERE id = p_id;
  RETURN v_title;
END $$;

REVOKE ALL ON FUNCTION public.purge_event(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_event(uuid) TO service_role;

-- Outlet: hanya outlet yang belum punya data operasional.
CREATE FUNCTION public.purge_outlet(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_name text;
BEGIN
  SELECT name INTO v_name FROM public.outlets WHERE id = p_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF EXISTS (SELECT 1 FROM public.members WHERE invited_outlet_id = p_id)
     OR EXISTS (SELECT 1 FROM public.staff_accounts WHERE outlet_id = p_id)
     OR EXISTS (SELECT 1 FROM public.outlet_devices WHERE outlet_id = p_id)
     OR EXISTS (SELECT 1 FROM public.assignments WHERE assigned_outlet_id = p_id)
     OR EXISTS (SELECT 1 FROM public.payments WHERE outlet_id = p_id)
     OR EXISTS (SELECT 1 FROM public.usage_logs WHERE outlet_id = p_id)
     OR EXISTS (SELECT 1 FROM public.menu_items WHERE outlet_id = p_id)
     OR EXISTS (SELECT 1 FROM public.events WHERE outlet_id = p_id)
     OR EXISTS (SELECT 1 FROM public.feedback WHERE outlet_id = p_id)
     OR EXISTS (SELECT 1 FROM public.esb_transactions WHERE outlet_id = p_id) THEN
    RAISE EXCEPTION 'PURGE: outlet ini masih dipakai data operasional. Nonaktifkan saja, jangan dihapus.';
  END IF;

  DELETE FROM public.package_outlets WHERE outlet_id = p_id;
  DELETE FROM public.scan_pairings WHERE outlet_id = p_id;
  DELETE FROM public.outlets WHERE id = p_id;
  RETURN v_name;
END $$;

REVOKE ALL ON FUNCTION public.purge_outlet(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_outlet(uuid) TO service_role;

-- Akun tim: hanya akun tanpa jejak apa pun. Kebanyakan akun lama akan ditolak;
-- untuk mereka, nonaktifkan saja supaya audit dan riwayat tetap utuh.
CREATE FUNCTION public.purge_staff(p_id uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_auth uuid;
BEGIN
  SELECT auth_user_id INTO v_auth FROM public.staff_accounts WHERE id = p_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF EXISTS (SELECT 1 FROM public.audit_logs WHERE actor_id = p_id)
     OR EXISTS (SELECT 1 FROM public.announcements WHERE created_by = p_id)
     OR EXISTS (SELECT 1 FROM public.app_settings WHERE updated_by = p_id)
     OR EXISTS (SELECT 1 FROM public.assignments WHERE assigned_by = p_id OR closed_by = p_id)
     OR EXISTS (SELECT 1 FROM public.device_shifts WHERE staff_id = p_id)
     OR EXISTS (SELECT 1 FROM public.event_attendance WHERE checked_in_by = p_id)
     OR EXISTS (SELECT 1 FROM public.events WHERE created_by = p_id)
     OR EXISTS (SELECT 1 FROM public.feedback WHERE replied_by = p_id)
     OR EXISTS (SELECT 1 FROM public.member_tokens WHERE created_by = p_id)
     OR EXISTS (SELECT 1 FROM public.members WHERE invited_by = p_id)
     OR EXISTS (SELECT 1 FROM public.outlet_devices WHERE registered_by = p_id)
     OR EXISTS (SELECT 1 FROM public.package_versions WHERE published_by = p_id)
     OR EXISTS (SELECT 1 FROM public.packages WHERE created_by = p_id)
     OR EXISTS (SELECT 1 FROM public.payments WHERE recorded_by = p_id OR verified_by = p_id)
     OR EXISTS (SELECT 1 FROM public.public_holidays WHERE created_by = p_id)
     OR EXISTS (SELECT 1 FROM public.staff_accounts WHERE created_by = p_id)
     OR EXISTS (SELECT 1 FROM public.staff_tokens WHERE staff_id = p_id OR created_by = p_id)
     OR EXISTS (SELECT 1 FROM public.usage_logs WHERE staff_id = p_id OR cancelled_by = p_id) THEN
    RAISE EXCEPTION 'PURGE: akun ini sudah punya jejak aktivitas. Nonaktifkan saja, jangan dihapus.';
  END IF;

  DELETE FROM public.staff_tokens WHERE staff_id = p_id;
  DELETE FROM public.staff_accounts WHERE id = p_id;
  -- Pemanggil (server action) menghapus auth user lewat Admin API setelah ini.
  RETURN v_auth;
END $$;

REVOKE ALL ON FUNCTION public.purge_staff(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_staff(uuid) TO service_role;

-- Perangkat kasir: hanya perangkat yang belum punya shift atau pemakaian.
CREATE FUNCTION public.purge_device(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_label text;
BEGIN
  SELECT label INTO v_label FROM public.outlet_devices WHERE id = p_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF EXISTS (SELECT 1 FROM public.device_shifts WHERE device_id = p_id)
     OR EXISTS (SELECT 1 FROM public.usage_logs WHERE device_id = p_id) THEN
    RAISE EXCEPTION 'PURGE: perangkat ini sudah punya riwayat shift/pemakaian. Cabut saja, jangan dihapus.';
  END IF;

  DELETE FROM public.outlet_devices WHERE id = p_id;
  RETURN v_label;
END $$;

REVOKE ALL ON FUNCTION public.purge_device(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_device(uuid) TO service_role;

-- Menu: hanya menu yang belum dipakai blok paket atau riwayat klaim.
CREATE FUNCTION public.purge_menu_item(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_name text;
BEGIN
  SELECT name INTO v_name FROM public.menu_items WHERE id = p_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF EXISTS (SELECT 1 FROM public.benefit_block_menu_items WHERE menu_item_id = p_id)
     OR EXISTS (SELECT 1 FROM public.usage_logs WHERE menu_item_id = p_id) THEN
    RAISE EXCEPTION 'PURGE: menu ini sudah dipakai paket atau riwayat klaim. Nonaktifkan saja, jangan dihapus.';
  END IF;

  DELETE FROM public.menu_items WHERE id = p_id;
  RETURN v_name;
END $$;

REVOKE ALL ON FUNCTION public.purge_menu_item(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_menu_item(uuid) TO service_role;

-- Masukan: tidak punya child. Balasan di inbox member ikut dibuang.
CREATE FUNCTION public.purge_feedback(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_photo text;
BEGIN
  SELECT photo_path INTO v_photo FROM public.feedback WHERE id = p_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  DELETE FROM public.notifications WHERE source_type = 'feedback' AND source_id = p_id;
  DELETE FROM public.feedback WHERE id = p_id;
  RETURN v_photo;
END $$;

REVOKE ALL ON FUNCTION public.purge_feedback(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_feedback(uuid) TO service_role;

-- Pengumuman: hapus salinan inbox lalu barisnya. Audit tetap tersimpan.
CREATE FUNCTION public.purge_announcement(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_image text;
BEGIN
  SELECT image_path INTO v_image FROM public.announcements WHERE id = p_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  DELETE FROM public.notifications WHERE source_type = 'announcement' AND source_id = p_id;
  DELETE FROM public.announcements WHERE id = p_id;
  RETURN v_image;
END $$;

REVOKE ALL ON FUNCTION public.purge_announcement(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_announcement(uuid) TO service_role;
