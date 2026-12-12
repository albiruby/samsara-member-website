-- Pengiriman push dijadwalkan dari Supabase (pg_cron + pg_net), bukan Vercel Cron:
-- Vercel Hobby hanya mengizinkan cron harian, padahal antrean push perlu dicek tiap 5 menit.
-- Aman dijalankan tanpa konfigurasi: bila dua rahasia di Vault belum ada, fungsi tidak melakukan apa-apa.
--
-- Isi sekali per lingkungan (di SQL editor Supabase, nilai diketik sendiri, jangan masuk git):
--   select vault.create_secret('https://<domain-aplikasi>/api/cron/push', 'push_cron_url');
--   select vault.create_secret('<nilai CRON_SECRET yang sama dengan di Vercel>', 'push_cron_secret');
CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE OR REPLACE FUNCTION push_tick() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, vault, net AS $$
DECLARE s text; u text;
BEGIN
  SELECT decrypted_secret INTO s FROM vault.decrypted_secrets WHERE name = 'push_cron_secret';
  SELECT decrypted_secret INTO u FROM vault.decrypted_secrets WHERE name = 'push_cron_url';
  IF s IS NULL OR u IS NULL THEN RETURN; END IF;
  PERFORM net.http_get(url := u, headers := jsonb_build_object('Authorization', 'Bearer ' || s), timeout_milliseconds := 20000);
END $$;
REVOKE ALL ON FUNCTION push_tick() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('push-send', '*/5 * * * *', 'SELECT push_tick()');
