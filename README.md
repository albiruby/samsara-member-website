# Samsara Membership (development)

Monorepo pnpm. `apps/member`: aplikasi member (Next.js 16, Supabase).
Hosting development: Vercel Hobby + Supabase Free. Pindah ke Pro sebelum pilot memakai data asli.

## Menjalankan
1. `cp apps/member/.env.example apps/member/.env.local`, isi URL, publishable key, dan secret key
   (Supabase Dashboard > Project Settings > API Keys).
2. `pnpm install`
3. `pnpm dev` lalu buka http://localhost:3000

`/` adalah landing statis (`apps/member/public/landing.html`, disalin dari `deliverables/landing`).
Tombol Masuk ke `/masuk`; member yang masih login langsung diarahkan ke `/beranda`.
Kalau landing di `deliverables/` berubah, salin ulang dan ganti link `../mvp-prototype.html` menjadi `/masuk`.

## Membuat member uji + link undangan
```
cd apps/member
node --env-file=.env.local scripts/dev-invite.mjs 081234560001 "Rina Wulandari"
```
Buka link yang dicetak, ketik nomor HP yang sama, buat PIN. Login berikutnya di `/masuk`.

## Database
Migrasi ada di `supabase/migrations/`. Data contoh development (outlet, Superadmin/Ayu/Dimas/Sari,
paket Platinum, Gold, Silver, Work Booster) ada terpisah di `supabase/seed/dev_seed.sql`, hanya untuk
database lokal atau uji, jangan dijalankan di production.

## Catatan login
Supabase Auth phone login mewajibkan provider SMS, jadi akun member memakai email internal
`m-<member_id>@members.samsara.internal` + PIN sebagai password. Member tidak pernah melihat email ini.
Penguncian PIN (5 salah -> 15 menit, 5 lagi -> sampai reset) ada di tabel `login_guards`.

## Foto suasana
`apps/member/public/ambience/` berisi foto dari `source-assets/public-archive/ASSETS-SAMSARA/ambience`
(kaca patri = DSC09006, fasad = DSC08635, lounge = DSC08558), diperkecil ke lebar 800 dan 1600 px.
Daftarnya ada di `src/components/ambience.tsx`.

## Halaman admin (/admin)
- Admin outlet & superadmin masuk di `/admin/masuk` dengan email + password. Superadmin wajib 2FA (aplikasi authenticator).
- Akun tim diaktifkan lewat link sekali pakai (72 jam). Sementara dibuat dengan script, sebelum ada layar kelola tim:
  ```
  cd apps/member
  node --env-file=.env.local scripts/dev-staff-setup.mjs "Superadmin Dev" superadmin@samsara.test
  node --env-file=.env.local scripts/dev-staff-setup.mjs Ayu ayu@samsara.test
  ```
- Kode 2FA superadmin uji: `node --env-file=.env.local scripts/dev-totp.mjs` (membaca `DEV_SUPERADMIN_TOTP_SECRET`).
- Fitur: daftar member (admin outlet hanya outletnya), undang member (QR + salin link), undangan ulang.

## Akun uji member (development)
Isi `DEV_MEMBER_PHONE` dan `DEV_MEMBER_PIN` di `apps/member/.env.local` dengan member yang sudah aktif
(misalnya hasil `scripts/dev-invite.mjs`). Saat `pnpm dev`, halaman `/masuk` menampilkan tombol
**Isi akun uji** yang mengisi form otomatis. Tombol dan nilainya tidak pernah ada di build production.

Hal yang sama di `/admin/masuk`: tombol **Superadmin uji** (`DEV_SUPERADMIN_EMAIL`/`DEV_SUPERADMIN_PASSWORD`) dan
**Admin outlet uji** (`DEV_ADMIN_EMAIL`/`DEV_ADMIN_PASSWORD`). Di `/admin/2fa`, tombol **Isi kode uji** membuat kode
dari `DEV_SUPERADMIN_TOTP_SECRET`, hanya untuk akun superadmin uji.

## Paket, menu, assign, pembayaran
- `/admin/menu`: master menu per outlet (admin outlet hanya outletnya). Menu tidak dihapus, hanya dinonaktifkan.
- `/admin/paket`: superadmin merakit paket dari blok diskon, privilege, dan kuota klaim; mulai dari starter template.
  Mengubah paket yang sudah terbit membuat draft versi baru; versi terbit dikunci di database (trigger), jadi member
  lama tetap memakai isi versi saat di-assign. Admin outlet hanya melihat paket yang berlaku di outletnya.
- `/admin/member/[id]/paket`: assign paket + catat pembayaran dalam satu transaksi (`assign_package`).
  Paket yang sama tidak boleh tumpang tindih; perpanjangan otomatis dijadwalkan setelah yang berjalan berakhir.
  Bayar di kasir wajib nomor struk ESB (unik per outlet); transfer wajib bukti (bucket privat `payment-proofs`).
- `/admin/pembayaran`: superadmin memverifikasi/menolak transfer. Superadmin bisa mengakhiri paket aktif atau
  membatalkan paket terjadwal dengan alasan (tercatat di audit log).
- Migrasi: `20261211000300_package_builder.sql`, `20261211000400_assign_payment.sql`.

## QR member, scan, klaim
- Beranda member menampilkan QR yang berganti tiap 30 detik, dibuat di HP dari secret per perangkat
  (`member_devices`, maks 3 HP aktif). Tetap jalan tanpa sinyal setelah dibuka sekali. "Keluar" mencabut QR di HP itu.
  Di bawah QR ada kode 6 angka cadangan untuk dipakai bersama nomor HP bila kamera staff bermasalah.
- `/admin/scan`: kamera (BarcodeDetector, cadangan jsQR), pemindai kasir USB, atau kode manual.
  Token QR sekali pakai (`qr_token_uses`); QR kedaluwarsa, dipakai ulang, atau palsu ditolak dan dicatat.
  Setelah scan, staff memilih menu lalu `claim_benefit` memeriksa semua aturan dalam satu transaksi
  (outlet, masa paket, hari, libur nasional, jam, kuota harian/total) dan mengunci assignment supaya dua scan
  bersamaan tidak melewati kuota. Paket diskon/privilege dicatat sebagai kunjungan (struk dan nominal opsional).
- `/admin/klaim`: log per outlet per tanggal. Pembatalan: admin outlet dalam 15 menit, setelah itu superadmin.
- Migrasi: `20261211000500_claims.sql`.
- Belum: akun staff kasir di perangkat outlet (scan saat ini lewat akun admin outlet/superadmin).

## Deploy ke Vercel
Proyek Vercel `samsara-member-website` terhubung ke repo ini; setiap push ke `main` = deploy production,
branch lain = preview.
- **Root Directory:** `apps/member` (Framework: Next.js). pnpm terdeteksi dari `packageManager`.
- **Region fungsi:** `sin1` (Singapura) lewat `apps/member/vercel.json`, sebelahan dengan Supabase `ap-southeast-1`.
- **Node:** 24.x (`engines` di `apps/member/package.json`), sama dengan development.
- **Environment variables** (Settings > Environment Variables):

  | Nama | Target | Catatan |
  |---|---|---|
  | `NEXT_PUBLIC_SUPABASE_URL` | Production, Preview | publik |
  | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Production, Preview | publik |
  | `SUPABASE_SECRET_KEY` | Production, Preview | **Sensitive**, isi manual dari Supabase > API Keys |
  | `NEXT_PUBLIC_SITE_URL` | Production | dasar link undangan; preview memakai host-nya sendiri |

  `NEXT_PUBLIC_*` dibaca saat build: setelah mengubahnya, deploy ulang. `DEV_*` tidak dipakai di production
  (tombol akun uji hanya muncul di `pnpm dev`).
- **Batas upload:** fungsi Vercel menerima body maks 4,5 MB, jadi bukti transfer dibatasi 4 MB.
- **Akses preview:** URL preview dilindungi Vercel Authentication (perlu login Vercel). Domain production
  `samsara-member-website.vercel.app` terbuka untuk umum.
- **Database:** migrasi di `supabase/migrations` diterapkan ke Supabase lebih dulu, baru push kode yang memakainya.
