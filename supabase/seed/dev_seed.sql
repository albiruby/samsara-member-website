-- DATA CONTOH untuk development. JANGAN dijalankan di production.
-- Sengaja di luar supabase/migrations supaya tidak ikut terpasang saat migrasi.
-- Jalankan manual hanya di database lokal/uji.
DO $$
DECLARE
  o_sbg uuid; s_sup uuid; s_adm uuid;
  p uuid; v uuid; b uuid;
  pkg record;
BEGIN
  INSERT INTO outlets (code, name, city, status) VALUES ('SMS-BGR','Samsara','Bogor','active') RETURNING id INTO o_sbg;
  INSERT INTO outlets (code, name, city, status) VALUES
    ('SVG-SKB','Svarga','Sukabumi','active'), ('GRV-BGR','Grove','Bogor','active'), ('OPC','Outpace',NULL,'coming_soon');

  INSERT INTO staff_accounts (name, role, mfa_required) VALUES ('Superadmin Dev','superadmin',true) RETURNING id INTO s_sup;
  INSERT INTO staff_accounts (name, role, outlet_id, created_by) VALUES ('Ayu','admin',o_sbg,s_sup) RETURNING id INTO s_adm;
  INSERT INTO staff_accounts (name, role, outlet_id, created_by) VALUES ('Dimas','staff',o_sbg,s_sup), ('Sari','staff',o_sbg,s_sup);

  INSERT INTO menu_items (outlet_id, name, category) VALUES
    (o_sbg,'Kopi Susu Samsara','Kopi'),(o_sbg,'Americano','Kopi'),(o_sbg,'Cappuccino','Kopi'),(o_sbg,'Teh Melati','Teh');
  INSERT INTO public_holidays (holiday_date, name) VALUES ('2026-12-25','Hari Raya Natal'),('2027-01-01','Tahun Baru 2027');

  -- Platinum, Gold, Silver: paket privilege, tanpa batas waktu (menunggu keputusan Samsara).
  FOR pkg IN SELECT * FROM (VALUES
      ('Platinum', 20, '[{"text":"Bebas minimum charge","area":"<menunggu definisi>"},{"text":"Ruang VIP bebas jam","area":null}]'::jsonb),
      ('Gold',     20, '[{"text":"Minimum charge berlaku","area":null},{"text":"Ruang VIP aturan normal","area":null}]'::jsonb),
      ('Silver',   10, '[{"text":"Minimum charge berlaku","area":null},{"text":"Ruang VIP aturan normal","area":null}]'::jsonb)
    ) AS t(name, pct, privs)
  LOOP
    INSERT INTO packages (template_id, name, status, self_service, created_by)
      SELECT id, pkg.name, 'active', false, s_sup FROM package_templates WHERE code = 'privilege_package' RETURNING id INTO p;
    INSERT INTO package_versions (package_id, version_no, description, terms, price_idr, duration_days, published_by, published_at)
      VALUES (p, 1, 'Paket privilege untuk tamu pilihan Samsara Bogor.', 'Diberikan tim Samsara, tidak bisa dibeli sendiri.', 0, NULL, s_sup, now())
      RETURNING id INTO v;
    UPDATE packages SET current_version_id = v WHERE id = p;
    INSERT INTO package_outlets VALUES (p, o_sbg);
    INSERT INTO benefit_blocks (package_version_id, type, params, sort_order)
      VALUES (v, 'discount', jsonb_build_object('percent', pkg.pct, 'applies_to', 'all'), 0);
    INSERT INTO benefit_blocks (package_version_id, type, params, sort_order)
      SELECT v, 'privilege', e.value, e.ord::int FROM jsonb_array_elements(pkg.privs) WITH ORDINALITY AS e(value, ord);
  END LOOP;

  -- Work Booster
  INSERT INTO packages (template_id, name, status, self_service, created_by)
    SELECT id, 'Work Booster', 'active', true, s_sup FROM package_templates WHERE code = 'daily_subscription' RETURNING id INTO p;
  INSERT INTO package_versions (package_id, version_no, description, terms, price_idr, duration_days, published_by, published_at)
    VALUES (p, 1, 'Satu kopi setiap hari kerja selama 30 hari.',
            'Klaim Senin-Jumat 08.00-16.00 WIB, maksimal 1 kali per hari. Tidak berlaku di libur nasional. Hari yang tidak diklaim hangus.',
            250000, 30, s_sup, now()) RETURNING id INTO v;
  UPDATE packages SET current_version_id = v WHERE id = p;
  INSERT INTO package_outlets VALUES (p, o_sbg);
  INSERT INTO benefit_blocks (package_version_id, type, params, sort_order) VALUES
    (v, 'claim_quota', '{"max_per_day":1,"max_total":null,"days":[1,2,3,4,5],"block_public_holidays":true,"time_from":"08:00","time_to":"16:00"}', 0)
    RETURNING id INTO b;
  INSERT INTO benefit_block_menu_items (block_id, menu_item_id)
    SELECT b, id FROM menu_items WHERE outlet_id = o_sbg AND category = 'Kopi';

  INSERT INTO app_settings (key, value) VALUES
    ('privacy_policy_version', '"draft-2026-12"'),
    ('invite_message', '"Halo {nama}, kamu diundang jadi member Samsara Group. Buka link ini (berlaku 7 hari, sekali pakai): {link}"');
END $$;
