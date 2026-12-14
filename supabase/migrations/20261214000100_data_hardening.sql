-- Pengerasan data member:
-- 1) Hapus member permanen hanya bila belum punya riwayat pembayaran/pemakaian.
--    Semua relasi ke members memakai NO ACTION, jadi urutan hapus harus eksplisit.
-- 2) Retensi login_attempts: dipakai untuk batas per IP 1 jam, sisanya dibuang.

CREATE FUNCTION purge_member(p_member uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  n_pay int;
  n_use int;
  v_auth uuid;
BEGIN
  SELECT auth_user_id INTO v_auth FROM public.members WHERE id = p_member;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Riwayat keuangan dan pemakaian tidak boleh hilang. Untuk member seperti
  -- ini, satu-satunya jalan adalah blokir akun (setMemberStatus).
  SELECT count(*) INTO n_pay FROM public.payments WHERE member_id = p_member;
  SELECT count(*) INTO n_use FROM public.usage_logs WHERE member_id = p_member;
  IF n_pay > 0 OR n_use > 0 THEN
    RAISE EXCEPTION 'PURGE: member ini punya riwayat pembayaran/pemakaian. Blokir saja, jangan dihapus.';
  END IF;

  -- Urutan mengikuti foreign key: qr_token_uses menunjuk member_devices,
  -- event_rsvps menunjuk event_invitations, usage_logs menunjuk assignments,
  -- dan assignments menunjuk payments.
  DELETE FROM public.qr_token_uses q
    USING public.member_devices d
    WHERE q.device_id = d.id AND d.member_id = p_member;
  DELETE FROM public.usage_logs          WHERE member_id = p_member;
  DELETE FROM public.event_rsvps         WHERE member_id = p_member;
  DELETE FROM public.event_answers       WHERE member_id = p_member;
  DELETE FROM public.event_attendance    WHERE member_id = p_member;
  DELETE FROM public.event_invitations   WHERE member_id = p_member;
  DELETE FROM public.assignments         WHERE member_id = p_member;
  DELETE FROM public.payments            WHERE member_id = p_member;
  DELETE FROM public.esb_transactions    WHERE member_id = p_member;
  DELETE FROM public.feedback            WHERE member_id = p_member;
  DELETE FROM public.notifications       WHERE member_id = p_member;
  DELETE FROM public.push_subscriptions  WHERE member_id = p_member;
  DELETE FROM public.member_tokens       WHERE member_id = p_member;
  DELETE FROM public.member_devices      WHERE member_id = p_member;
  DELETE FROM public.member_status       WHERE member_id = p_member;
  DELETE FROM public.members             WHERE id = p_member;

  -- Pemanggil (server action) menghapus auth user lewat Admin API setelah ini.
  RETURN v_auth;
END $$;

-- Fungsi SECURITY DEFINER tidak boleh bisa dipanggil dari browser hanya dengan
-- anon key. Hanya server (service role) yang menjalankan penghapusan.
REVOKE ALL ON FUNCTION public.purge_member(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_member(uuid) TO service_role;

-- 03:30 WIB. login_guards tetap disimpan sampai dibuka admin; yang dibuang
-- hanya jejak percobaan yang sudah tidak dipakai pengecekan per IP.
SELECT cron.schedule('login-attempts-retention', '30 20 * * *', $$
  DELETE FROM login_attempts WHERE created_at < now() - interval '90 days';
$$);
