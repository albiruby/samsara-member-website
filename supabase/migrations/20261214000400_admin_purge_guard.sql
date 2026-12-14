-- purge_package harus bisa membuang versi paket yang sudah terbit (mis. paket
-- aktif yang belum pernah di-assign). Guard versi terbit tetap berlaku untuk
-- semua operasi lain; hanya pemanggilan purge yang memakai penanda transaksi.
--
-- Penanda memakai GUC lokal transaksi, jadi tidak mengubah perilaku request
-- lain dan hilang otomatis saat transaksi selesai.

CREATE OR REPLACE FUNCTION public.guard_published_version()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE vid uuid;
BEGIN
  IF current_setting('app.admin_purge', true) = 'on' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  IF TG_TABLE_NAME = 'package_versions' THEN
    IF TG_OP = 'UPDATE' AND OLD.published_at IS NULL THEN RETURN NEW; END IF;
    IF TG_OP = 'DELETE' AND OLD.published_at IS NULL THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'Versi paket yang sudah terbit tidak bisa diubah' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_TABLE_NAME = 'benefit_blocks' THEN
    vid := COALESCE(NEW.package_version_id, OLD.package_version_id);
  ELSE
    SELECT b.package_version_id INTO vid FROM benefit_blocks b WHERE b.id = COALESCE(NEW.block_id, OLD.block_id);
  END IF;
  IF EXISTS (SELECT 1 FROM package_versions WHERE id = vid AND published_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Blok paket yang sudah terbit tidak bisa diubah' USING ERRCODE = 'check_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $function$;

CREATE OR REPLACE FUNCTION public.purge_package(p_id uuid) RETURNS text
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

  -- Hanya transaksi ini yang boleh melewati guard versi terbit.
  PERFORM set_config('app.admin_purge', 'on', true);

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
