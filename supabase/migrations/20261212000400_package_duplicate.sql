-- Duplikasi paket: salinan versi berjalan jadi paket baru (draft versi 1).
-- Pemegang paket asli tidak ikut; blok benefit dan menunya disalin.
CREATE FUNCTION package_duplicate(p_package uuid, p_name text, p_staff uuid) RETURNS uuid
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE src package_versions; tid uuid; pid uuid; vid uuid; b benefit_blocks; nb uuid;
BEGIN
  SELECT v.* INTO src FROM packages p JOIN package_versions v ON v.id = p.current_version_id WHERE p.id = p_package;
  IF NOT FOUND THEN RAISE EXCEPTION 'Paket belum punya versi terbit'; END IF;
  SELECT template_id INTO tid FROM packages WHERE id = p_package;

  INSERT INTO packages (template_id, name, status, created_by) VALUES (tid, p_name, 'draft', p_staff) RETURNING id INTO pid;
  INSERT INTO package_versions (package_id, version_no, description, terms, image_path, price_idr, duration_days, outlet_ids)
    VALUES (pid, 1, src.description, src.terms, src.image_path, src.price_idr, src.duration_days, src.outlet_ids)
    RETURNING id INTO vid;
  FOR b IN SELECT * FROM benefit_blocks WHERE package_version_id = src.id ORDER BY sort_order LOOP
    INSERT INTO benefit_blocks (package_version_id, type, params, sort_order)
      VALUES (vid, b.type, b.params, b.sort_order) RETURNING id INTO nb;
    INSERT INTO benefit_block_menu_items (block_id, menu_item_id)
      SELECT nb, menu_item_id FROM benefit_block_menu_items WHERE block_id = b.id;
  END LOOP;
  RETURN pid;
END $$;

REVOKE ALL ON FUNCTION package_duplicate(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
