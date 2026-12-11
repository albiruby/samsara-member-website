-- =====================================================================
-- Pembuat paket dan master menu
-- - Outlet paket ikut dibekukan per versi (package_versions.outlet_ids);
--   package_outlets disinkronkan saat versi dipublikasikan.
-- - Paling banyak satu draft per paket.
-- - Versi yang sudah dipublikasikan, beserta blok dan menunya, tidak bisa
--   diubah atau dihapus (riwayat klaim tetap sesuai isi saat itu).
-- - Semua langkah yang menyentuh beberapa tabel lewat fungsi agar atomik.
--   Fungsi hanya bisa dipanggil server (secret key), bukan dari browser.
-- =====================================================================

ALTER TABLE package_versions ADD COLUMN outlet_ids uuid[] NOT NULL DEFAULT '{}';
UPDATE package_versions v
   SET outlet_ids = ARRAY(SELECT po.outlet_id FROM package_outlets po WHERE po.package_id = v.package_id);

CREATE UNIQUE INDEX one_draft_per_package ON package_versions (package_id) WHERE published_at IS NULL;

-- Nama menu unik per outlet (tanpa beda huruf besar/kecil).
CREATE UNIQUE INDEX menu_items_name_per_outlet ON menu_items (outlet_id, lower(name));

-- ---------------------------------------------------------------------
-- Penjaga riwayat: versi terbit beku
-- ---------------------------------------------------------------------
CREATE FUNCTION guard_published_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE vid uuid;
BEGIN
  IF TG_TABLE_NAME = 'package_versions' THEN
    -- Satu-satunya perubahan yang boleh: draft -> terbit.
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
END $$;

CREATE TRIGGER package_versions_frozen BEFORE UPDATE OR DELETE ON package_versions
  FOR EACH ROW EXECUTE FUNCTION guard_published_version();
CREATE TRIGGER benefit_blocks_frozen BEFORE INSERT OR UPDATE OR DELETE ON benefit_blocks
  FOR EACH ROW EXECUTE FUNCTION guard_published_version();
CREATE TRIGGER block_menu_frozen BEFORE INSERT OR UPDATE OR DELETE ON benefit_block_menu_items
  FOR EACH ROW EXECUTE FUNCTION guard_published_version();

-- ---------------------------------------------------------------------
-- Fungsi pembuat paket
-- ---------------------------------------------------------------------
-- Tulis ulang blok sebuah draft. p_blocks: [{type, params, menu_item_ids?}]
CREATE FUNCTION package_write_blocks(p_version uuid, p_blocks jsonb) RETURNS void
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE b jsonb; i int := 0; bid uuid;
BEGIN
  DELETE FROM benefit_block_menu_items WHERE block_id IN (SELECT id FROM benefit_blocks WHERE package_version_id = p_version);
  DELETE FROM benefit_blocks WHERE package_version_id = p_version;
  FOR b IN SELECT * FROM jsonb_array_elements(COALESCE(p_blocks, '[]')) LOOP
    INSERT INTO benefit_blocks (package_version_id, type, params, sort_order)
      VALUES (p_version, (b->>'type')::block_type, b->'params', i) RETURNING id INTO bid;
    INSERT INTO benefit_block_menu_items (block_id, menu_item_id)
      SELECT DISTINCT bid, m::uuid FROM jsonb_array_elements_text(COALESCE(b->'menu_item_ids', '[]')) AS m;
    i := i + 1;
  END LOOP;
END $$;

-- Paket baru (draft versi 1) dari starter template atau kosong.
CREATE FUNCTION package_create(p_name text, p_template_code text, p_outlet_ids uuid[], p_staff uuid)
RETURNS uuid LANGUAGE plpgsql SET search_path = public AS $$
DECLARE t package_templates; pid uuid; vid uuid;
BEGIN
  IF p_template_code IS NOT NULL THEN
    SELECT * INTO t FROM package_templates WHERE code = p_template_code;
    IF NOT FOUND THEN RAISE EXCEPTION 'Template tidak dikenal'; END IF;
  END IF;
  INSERT INTO packages (template_id, name, status, created_by)
    VALUES (t.id, p_name, 'draft', p_staff) RETURNING id INTO pid;
  INSERT INTO package_versions (package_id, version_no, description, terms, price_idr, duration_days, outlet_ids)
    VALUES (pid, 1, t.description, '', COALESCE((t.default_config->>'price_idr')::bigint, 0),
            (t.default_config->>'duration_days')::int, p_outlet_ids)
    RETURNING id INTO vid;
  PERFORM package_write_blocks(vid, t.default_blocks);
  RETURN pid;
END $$;

-- Buka draft untuk mengubah paket: pakai draft yang ada, atau salin versi terbit terakhir.
CREATE FUNCTION package_draft_open(p_package uuid) RETURNS uuid
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE cur package_versions; vid uuid; b benefit_blocks; nb uuid;
BEGIN
  -- Kunci paket dulu supaya dua admin yang membuka bersamaan tidak membuat dua draft.
  PERFORM 1 FROM packages WHERE id = p_package FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Paket tidak ditemukan'; END IF;

  SELECT id INTO vid FROM package_versions WHERE package_id = p_package AND published_at IS NULL;
  IF FOUND THEN RETURN vid; END IF;

  SELECT v.* INTO cur FROM packages p JOIN package_versions v ON v.id = p.current_version_id WHERE p.id = p_package;
  IF NOT FOUND THEN RAISE EXCEPTION 'Paket tidak ditemukan'; END IF;

  INSERT INTO package_versions (package_id, version_no, description, terms, image_path, price_idr, duration_days, outlet_ids)
    SELECT p_package, max(version_no) + 1, cur.description, cur.terms, cur.image_path, cur.price_idr, cur.duration_days, cur.outlet_ids
      FROM package_versions WHERE package_id = p_package
    RETURNING id INTO vid;
  FOR b IN SELECT * FROM benefit_blocks WHERE package_version_id = cur.id ORDER BY sort_order LOOP
    INSERT INTO benefit_blocks (package_version_id, type, params, sort_order)
      VALUES (vid, b.type, b.params, b.sort_order) RETURNING id INTO nb;
    INSERT INTO benefit_block_menu_items (block_id, menu_item_id)
      SELECT nb, menu_item_id FROM benefit_block_menu_items WHERE block_id = b.id;
  END LOOP;
  RETURN vid;
END $$;

-- Simpan isi draft. p_fields: {description, terms, price_idr, duration_days, outlet_ids}
CREATE FUNCTION package_draft_save(p_version uuid, p_name text, p_fields jsonb, p_blocks jsonb) RETURNS void
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE pid uuid;
BEGIN
  SELECT package_id INTO pid FROM package_versions WHERE id = p_version AND published_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Draft tidak ditemukan'; END IF;
  UPDATE packages SET name = p_name WHERE id = pid;
  UPDATE package_versions SET
    description   = NULLIF(p_fields->>'description', ''),
    terms         = COALESCE(p_fields->>'terms', ''),
    price_idr     = (p_fields->>'price_idr')::bigint,
    duration_days = (p_fields->>'duration_days')::int,
    outlet_ids    = ARRAY(SELECT jsonb_array_elements_text(p_fields->'outlet_ids')::uuid)
  WHERE id = p_version;
  PERFORM package_write_blocks(p_version, p_blocks);
END $$;

-- Terbitkan draft: jadi versi berjalan, paket aktif, outlet disinkronkan.
CREATE FUNCTION package_publish(p_version uuid, p_staff uuid) RETURNS void
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v package_versions;
BEGIN
  SELECT * INTO v FROM package_versions WHERE id = p_version AND published_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Draft tidak ditemukan'; END IF;
  IF cardinality(v.outlet_ids) = 0 THEN RAISE EXCEPTION 'Pilih minimal satu outlet'; END IF;
  IF NOT EXISTS (SELECT 1 FROM benefit_blocks WHERE package_version_id = p_version) THEN
    RAISE EXCEPTION 'Tambahkan minimal satu blok benefit';
  END IF;
  UPDATE package_versions SET published_at = now(), published_by = p_staff WHERE id = p_version;
  UPDATE packages SET current_version_id = p_version, status = 'active', archived_at = NULL WHERE id = v.package_id;
  DELETE FROM package_outlets WHERE package_id = v.package_id;
  INSERT INTO package_outlets (package_id, outlet_id) SELECT v.package_id, unnest(v.outlet_ids);
END $$;

-- Buang draft. Paket yang belum pernah terbit ikut dihapus.
CREATE FUNCTION package_draft_discard(p_version uuid) RETURNS boolean
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE pid uuid; never_published boolean;
BEGIN
  SELECT v.package_id, p.current_version_id IS NULL INTO pid, never_published
    FROM package_versions v JOIN packages p ON p.id = v.package_id
   WHERE v.id = p_version AND v.published_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Draft tidak ditemukan'; END IF;
  PERFORM package_write_blocks(p_version, '[]');
  DELETE FROM package_versions WHERE id = p_version;
  IF never_published THEN DELETE FROM packages WHERE id = pid; END IF;
  RETURN never_published;
END $$;

-- Hanya server (secret key) yang boleh memanggil.
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'package_write_blocks(uuid,jsonb)', 'package_create(text,text,uuid[],uuid)', 'package_draft_open(uuid)',
    'package_draft_save(uuid,text,jsonb,jsonb)', 'package_publish(uuid,uuid)', 'package_draft_discard(uuid)',
    'guard_published_version()'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
END $$;
