-- Gambar event & pengumuman: publik (ditampilkan ke member), hanya diunggah server.
-- Foto masukan member: privat, admin membuka lewat signed URL.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('media', 'media', true, 2097152, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('feedback-photos', 'feedback-photos', false, 4194304, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;
