-- =====================================================================
-- Samsara Membership: skema database v3 (PostgreSQL 17 / Supabase)
-- 11 Desember 2026, mengikuti Brief Developer V2 (9 Des 2026)
--
-- Model:
--   * 4 peran bertingkat: superadmin (holding, semua outlet) > admin
--     (1 outlet; buat member, undangan, reset PIN, assign paket, catat
--     pembayaran, juga bisa scan) > staff (1 outlet; scan klaim, catat
--     kunjungan, check-in event) > member.
--   * Membership global gratis, invite-only, punya masa berlaku sendiri.
--   * Paket dirakit superadmin dari 3 tipe blok benefit: diskon, privilege,
--     kuota klaim. Platinum, Gold, Silver, Work Booster = 4 paket setara.
--   * Assignment = member x paket, dengan masa berlaku dan pembayaran sendiri.
--     Isi paket dibekukan per versi, jadi perubahan paket tidak mengubah
--     riwayat.
--   * Pembayaran manual: di kasir (nomor struk ESB wajib) atau transfer
--     (bukti + verifikasi superadmin). Siap untuk payment gateway fase 2.
--   * Notifikasi: inbox di aplikasi + Web Push. Tanpa WhatsApp / SMS.
--   * Event, undangan, RSVP, daftar tunggu, check-in, masukan event,
--     pengumuman, dan masukan umum masuk fase 1.
--
-- Konvensi: waktu disimpan timestamptz (UTC); aturan hari/jam dihitung di
-- Asia/Jakarta dari jam server. Uang dalam rupiah bulat (bigint).
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

-- ---------------------------------------------------------------------
-- ENUM
-- ---------------------------------------------------------------------
CREATE TYPE staff_role         AS ENUM ('superadmin', 'admin', 'staff');
CREATE TYPE account_status     AS ENUM ('active', 'blocked');
CREATE TYPE outlet_status      AS ENUM ('active', 'coming_soon', 'inactive');
CREATE TYPE package_status     AS ENUM ('draft', 'active', 'archived');
CREATE TYPE block_type         AS ENUM ('discount', 'privilege', 'claim_quota');
                                -- fase berikutnya: points, voucher, cashback, referral
CREATE TYPE assignment_status  AS ENUM ('scheduled', 'active', 'expired', 'ended', 'cancelled');
CREATE TYPE payment_method     AS ENUM ('cash', 'qris', 'card', 'bank_transfer', 'complimentary', 'gateway');
CREATE TYPE payment_status     AS ENUM ('paid', 'awaiting_verification', 'verified', 'rejected', 'refunded');
CREATE TYPE usage_kind         AS ENUM ('claim', 'visit');
CREATE TYPE usage_result       AS ENUM ('success', 'rejected');
CREATE TYPE token_purpose      AS ENUM ('invite', 'pin_reset');
CREATE TYPE notif_category     AS ENUM ('package', 'event', 'announcement', 'account', 'feedback');
CREATE TYPE event_status       AS ENUM ('draft', 'published', 'cancelled', 'finished');
CREATE TYPE rsvp_response      AS ENUM ('going', 'not_going', 'waitlisted');
CREATE TYPE attendance_kind    AS ENUM ('rsvp', 'walk_in');
CREATE TYPE question_type      AS ENUM ('rating', 'text', 'choice');
CREATE TYPE feedback_topic     AS ENUM ('package', 'claim', 'event', 'outlet', 'general');
CREATE TYPE feedback_status    AS ENUM ('new', 'in_progress', 'resolved');
CREATE TYPE publish_status     AS ENUM ('draft', 'scheduled', 'published', 'withdrawn');
CREATE TYPE sync_status        AS ENUM ('not_required', 'pending', 'synced', 'failed');

-- ---------------------------------------------------------------------
-- OUTLET, AKUN TIM, PERANGKAT OUTLET
-- ---------------------------------------------------------------------
CREATE TABLE outlets (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code             text NOT NULL UNIQUE,              -- 'SMS-BGR', 'SVG-SKB', ...
  name             text NOT NULL,                     -- 'Samsara', 'Svarga', 'Grove', 'Outpace'
  city             text,
  address          text,
  opening_hours    jsonb NOT NULL DEFAULT '{}',       -- {"mon":["08:00","22:00"], ...}
  status           outlet_status NOT NULL DEFAULT 'active',
  esb_branch_code  text,                              -- fase 3
  created_at       timestamptz NOT NULL DEFAULT now()
);

-- Peran bertingkat: superadmin > admin > staff. Admin juga bisa scan.
-- Superadmin: outlet_id NULL. Admin dan staff: wajib 1 outlet.
-- Satu akun per orang supaya setiap klaim tercatat atas nama yang melayani.
CREATE TABLE staff_accounts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id    uuid UNIQUE REFERENCES auth.users(id),  -- login penuh (admin/superadmin)
  name            text NOT NULL,
  phone           text UNIQUE,
  role            staff_role NOT NULL,
  outlet_id       uuid REFERENCES outlets(id),
  switch_pin_hash text,                                    -- PIN ganti pengguna di perangkat outlet
  status          account_status NOT NULL DEFAULT 'active',
  mfa_required    boolean NOT NULL DEFAULT false,          -- true untuk superadmin
  created_by      uuid REFERENCES staff_accounts(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_outlet_rule CHECK (
    (role = 'superadmin' AND outlet_id IS NULL) OR
    (role IN ('admin', 'staff') AND outlet_id IS NOT NULL)
  ),
  CONSTRAINT superadmin_mfa CHECK (role <> 'superadmin' OR mfa_required)
);

-- HP/tablet outlet yang didaftarkan admin. Sesi perangkat 12 jam; staff
-- bergantian dengan memilih nama + PIN ganti pengguna; layar terkunci
-- otomatis setelah 5 menit tidak dipakai (di sisi aplikasi).
CREATE TABLE outlet_devices (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  outlet_id           uuid NOT NULL REFERENCES outlets(id),
  label               text NOT NULL,                     -- 'Tablet kasir 1'
  device_secret_hash  text NOT NULL UNIQUE,
  registered_by       uuid NOT NULL REFERENCES staff_accounts(id),
  registered_at       timestamptz NOT NULL DEFAULT now(),
  last_seen_at        timestamptz,
  revoked_at          timestamptz
);

CREATE TABLE device_shifts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id   uuid NOT NULL REFERENCES outlet_devices(id),
  staff_id    uuid NOT NULL REFERENCES staff_accounts(id),
  started_at  timestamptz NOT NULL DEFAULT now(),
  ended_at    timestamptz
);

-- ---------------------------------------------------------------------
-- MEMBER & LOGIN
-- ---------------------------------------------------------------------
-- Satu nomor HP = satu member global. Dibuat admin (invite-only).
-- Nomor HP dan tanggal lahir hanya ditampilkan ke admin dan superadmin.
CREATE TABLE members (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id            uuid UNIQUE REFERENCES auth.users(id),  -- terisi saat aktivasi
  name                    text NOT NULL,
  phone                   text NOT NULL UNIQUE,                   -- E.164, +62...
  email                   text,
  birth_date              date,                                   -- diisi member saat onboarding
  photo_path              text,
  account_status          account_status NOT NULL DEFAULT 'active',
  joined_at               date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Jakarta')::date,
  invited_by              uuid NOT NULL REFERENCES staff_accounts(id),
  invited_outlet_id       uuid NOT NULL REFERENCES outlets(id),
  membership_valid_until  date,              -- NULL = tanpa batas (menunggu keputusan Samsara)
  activated_at            timestamptz,       -- PIN pertama dibuat
  pdp_consent_at          timestamptz,       -- persetujuan UU PDP
  pdp_consent_version     text,
  notif_prefs             jsonb NOT NULL DEFAULT '{"package":true,"event":true,"announcement":true}',
  esb_member_id           text,              -- fase 3
  created_at              timestamptz NOT NULL DEFAULT now()
);

-- Link undangan (7 hari) dan link reset PIN (24 jam), sekali pakai.
-- Undangan bisa ditampilkan sebagai QR di layar admin atau disalin sebagai
-- link. Saat dibuka, member wajib mengetik nomor HP yang cocok.
CREATE TABLE member_tokens (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id    uuid NOT NULL REFERENCES members(id),
  purpose      token_purpose NOT NULL,
  token_hash   text NOT NULL UNIQUE,            -- simpan hash, bukan token
  expires_at   timestamptz NOT NULL,
  used_at      timestamptz,
  failed_attempts int NOT NULL DEFAULT 0,      -- 5 nomor HP salah -> token dicabut
  revoked_at   timestamptz,                     -- dibuat ulang = yang lama dicabut
  created_by   uuid NOT NULL REFERENCES staff_accounts(id),
  created_at   timestamptz NOT NULL DEFAULT now()
);
-- Hanya satu token aktif per member per tujuan.
CREATE UNIQUE INDEX one_open_token
  ON member_tokens (member_id, purpose) WHERE used_at IS NULL AND revoked_at IS NULL;

-- Penguncian PIN (Supabase Auth hanya membatasi per IP).
-- Member: 5 salah -> kunci 15 menit; 5 salah lagi -> terkunci sampai link
-- reset dari admin. Admin/staff: 5 salah -> kunci 15 menit.
CREATE TABLE login_guards (
  subject_kind     text NOT NULL CHECK (subject_kind IN ('member', 'staff')),
  identifier       text NOT NULL,                -- nomor HP atau id staff
  failed_count     int NOT NULL DEFAULT 0,       -- 0 lagi setelah sukses
  soft_locks       int NOT NULL DEFAULT 0,
  locked_until     timestamptz,
  hard_locked_at   timestamptz,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (subject_kind, identifier)
);

CREATE TABLE login_attempts (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  subject_kind text NOT NULL,
  identifier  text NOT NULL,
  ip          inet,
  success     boolean NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX login_attempts_ip_time ON login_attempts (ip, created_at DESC);

-- Secret per perangkat member untuk QR dinamis (berganti 30 detik).
CREATE TABLE member_devices (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id    uuid NOT NULL REFERENCES members(id),
  qr_secret    bytea NOT NULL,
  label        text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  revoked_at   timestamptz
);

-- Web Push. Logout di perangkat menghapus langganan perangkat itu.
CREATE TABLE push_subscriptions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id        uuid NOT NULL REFERENCES members(id),
  endpoint         text NOT NULL UNIQUE,
  p256dh           text NOT NULL,
  auth_secret      text NOT NULL,
  user_agent       text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  last_success_at  timestamptz,
  failed_count     int NOT NULL DEFAULT 0,
  revoked_at       timestamptz                   -- 404/410 dari push service, atau logout
);

-- ---------------------------------------------------------------------
-- PAKET (dibuat superadmin)
-- ---------------------------------------------------------------------
-- Starter template: titik awal di pembuat paket.
CREATE TABLE package_templates (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code            text NOT NULL UNIQUE,
  name            text NOT NULL,
  description     text NOT NULL,
  default_config  jsonb NOT NULL,                -- harga, durasi
  default_blocks  jsonb NOT NULL,                -- daftar blok bawaan
  is_system       boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE packages (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id         uuid REFERENCES package_templates(id),
  name                text NOT NULL,              -- 'Platinum', 'Work Booster', ...
  status              package_status NOT NULL DEFAULT 'draft',
  -- Fase 2 (beli & perpanjang sendiri). FALSE = "tidak bisa dibeli sendiri",
  -- mis. Platinum/Gold/Silver hanya lewat admin.
  self_service        boolean NOT NULL DEFAULT false,
  current_version_id  uuid,                       -- FK ditambah setelah package_versions
  created_by          uuid NOT NULL REFERENCES staff_accounts(id),
  created_at          timestamptz NOT NULL DEFAULT now(),
  archived_at         timestamptz
);

-- Outlet tempat paket berlaku. Pembuat paket default 1 outlet (brief);
-- tabel ini tetap mendukung lebih dari satu bila nanti dibutuhkan.
-- Admin hanya bisa assign paket yang berlaku di outlet-nya.
CREATE TABLE package_outlets (
  package_id  uuid NOT NULL REFERENCES packages(id),
  outlet_id   uuid NOT NULL REFERENCES outlets(id),
  PRIMARY KEY (package_id, outlet_id)
);

-- Isi paket dibekukan per versi. Mengubah paket aktif = versi baru;
-- assignment lama tetap menunjuk versi saat di-assign.
CREATE TABLE package_versions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id       uuid NOT NULL REFERENCES packages(id),
  version_no       int NOT NULL,
  description      text,
  terms            text NOT NULL,                 -- syarat & ketentuan
  image_path       text,
  price_idr        bigint NOT NULL DEFAULT 0 CHECK (price_idr >= 0),
  duration_days    int CHECK (duration_days > 0), -- NULL = menunggu keputusan / tanpa batas
  published_by     uuid REFERENCES staff_accounts(id),
  published_at     timestamptz,                   -- NULL = masih draft
  UNIQUE (package_id, version_no)
);
ALTER TABLE packages
  ADD CONSTRAINT packages_current_version_fk
  FOREIGN KEY (current_version_id) REFERENCES package_versions(id);

CREATE TABLE benefit_blocks (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  package_version_id uuid NOT NULL REFERENCES package_versions(id),
  type               block_type NOT NULL,
  params             jsonb NOT NULL,              -- divalidasi Zod per tipe
  sort_order         int NOT NULL DEFAULT 0
);
-- params per tipe:
--   discount    {"percent":20, "applies_to":"all"}            atau
--               {"percent":10, "applies_to":"categories", "categories":["Kopi"]}
--   privilege   {"text":"Bebas minimum charge", "area":"<menunggu definisi>"}
--   claim_quota {"max_per_day":1, "max_total":null, "days":[1,2,3,4,5],
--                "block_public_holidays":true, "time_from":"08:00", "time_to":"16:00"}
--               menu yang bisa diklaim: benefit_block_menu_items

CREATE TABLE menu_items (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  outlet_id      uuid NOT NULL REFERENCES outlets(id),
  name           text NOT NULL,
  category       text,
  esb_menu_code  text,
  is_active      boolean NOT NULL DEFAULT true
);

CREATE TABLE benefit_block_menu_items (
  block_id      uuid NOT NULL REFERENCES benefit_blocks(id),
  menu_item_id  uuid NOT NULL REFERENCES menu_items(id),
  PRIMARY KEY (block_id, menu_item_id)
);

-- ---------------------------------------------------------------------
-- PEMBAYARAN (manual di fase 1, siap payment gateway di fase 2)
-- ---------------------------------------------------------------------
-- Di kasir (cash/qris/card): nomor struk ESB wajib, status 'paid'.
-- Transfer: bukti wajib, status 'awaiting_verification' sampai superadmin
-- memverifikasi. Paket tetap aktif sejak di-assign.
-- Komplimen: nominal 0, tanpa bukti.
CREATE TABLE payments (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id         uuid NOT NULL REFERENCES members(id),
  outlet_id         uuid NOT NULL REFERENCES outlets(id),   -- outlet tempat membayar
  method            payment_method NOT NULL,
  provider          text NOT NULL DEFAULT 'manual'
                    CHECK (provider IN ('manual', 'midtrans', 'xendit')),
  provider_ref      text,                                   -- id transaksi gateway (fase 2)
  esb_receipt_no    text,
  amount_idr        bigint NOT NULL CHECK (amount_idr >= 0),
  amount_note       text,                                   -- wajib bila beda dari harga paket (dicek di app)
  paid_on           date NOT NULL,
  proof_path        text,                                   -- bucket privat
  status            payment_status NOT NULL,
  recorded_by       uuid NOT NULL REFERENCES staff_accounts(id),
  verified_by       uuid REFERENCES staff_accounts(id),
  verified_at       timestamptz,
  rejection_reason  text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (method NOT IN ('cash', 'qris', 'card') OR esb_receipt_no IS NOT NULL),
  CHECK (method <> 'bank_transfer' OR proof_path IS NOT NULL),
  CHECK (method <> 'complimentary' OR amount_idr = 0),
  CHECK (status <> 'rejected' OR rejection_reason IS NOT NULL)
);
-- Satu struk ESB hanya dipakai sekali per outlet.
CREATE UNIQUE INDEX receipt_once
  ON payments (outlet_id, esb_receipt_no) WHERE esb_receipt_no IS NOT NULL;
CREATE INDEX payments_to_verify ON payments (created_at) WHERE status = 'awaiting_verification';

-- ---------------------------------------------------------------------
-- ASSIGNMENT (paket milik member)
-- ---------------------------------------------------------------------
CREATE TABLE assignments (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id          uuid NOT NULL REFERENCES members(id),
  package_id         uuid NOT NULL REFERENCES packages(id),
  package_version_id uuid NOT NULL REFERENCES package_versions(id),
  assigned_outlet_id uuid NOT NULL REFERENCES outlets(id),
  payment_id         uuid REFERENCES payments(id),    -- satu pembayaran bisa untuk beberapa paket
  price_idr          bigint NOT NULL DEFAULT 0,       -- harga saat di-assign
  start_date         date NOT NULL,
  end_date           date,                            -- NULL = tanpa batas
  status             assignment_status NOT NULL DEFAULT 'scheduled',
  assigned_by        uuid NOT NULL REFERENCES staff_accounts(id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  closed_at          timestamptz,                     -- diakhiri / dibatalkan superadmin
  closed_by          uuid REFERENCES staff_accounts(id),
  close_reason       text,
  esb_sync           sync_status NOT NULL DEFAULT 'not_required',
  CHECK (end_date IS NULL OR end_date >= start_date),
  CHECK (status NOT IN ('ended', 'cancelled') OR (closed_at IS NOT NULL AND close_reason IS NOT NULL))
);
-- Kombinasi paket tidak dibatasi (Platinum + Gold + Silver boleh), tetapi
-- paket yang sama hanya aktif satu; perpanjangan berstatus 'scheduled'.
CREATE UNIQUE INDEX one_active_per_package
  ON assignments (member_id, package_id) WHERE status = 'active';
CREATE INDEX assignments_member ON assignments (member_id, status);
CREATE INDEX assignments_ending ON assignments (end_date) WHERE status = 'active';

-- Status member dihitung, tidak disimpan.
CREATE VIEW member_status AS
SELECT m.id AS member_id,
       CASE
         WHEN m.account_status = 'blocked' THEN 'blocked'
         WHEN m.activated_at IS NULL THEN 'invited'
         WHEN m.membership_valid_until IS NOT NULL
          AND m.membership_valid_until < (now() AT TIME ZONE 'Asia/Jakarta')::date THEN 'membership_expired'
         ELSE 'active'
       END AS status,
       EXISTS (SELECT 1 FROM assignments a
               WHERE a.member_id = m.id AND a.status = 'active') AS has_active_package
FROM members m;

-- ---------------------------------------------------------------------
-- KLAIM & KUNJUNGAN
-- ---------------------------------------------------------------------
-- Hanya libur nasional. Cuti bersama bukan hari libur di sistem.
CREATE TABLE public_holidays (
  holiday_date  date PRIMARY KEY,
  name          text NOT NULL,
  created_by    uuid REFERENCES staff_accounts(id)
);

-- Semua hasil scan dicatat, termasuk yang ditolak beserta alasannya.
CREATE TABLE usage_logs (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id   uuid REFERENCES assignments(id),
  member_id       uuid NOT NULL REFERENCES members(id),
  block_id        uuid REFERENCES benefit_blocks(id),
  outlet_id       uuid NOT NULL REFERENCES outlets(id),
  staff_id        uuid NOT NULL REFERENCES staff_accounts(id),
  device_id       uuid REFERENCES outlet_devices(id),
  kind            usage_kind NOT NULL,
  result          usage_result NOT NULL,
  reject_code     text,   -- QR_EXPIRED, QR_REUSED, MEMBER_BLOCKED, MEMBERSHIP_EXPIRED,
                          -- OUTLET_NOT_COVERED, NOT_STARTED, EXPIRED, NOT_ALLOWED_DAY,
                          -- HOLIDAY, OUTSIDE_HOURS, DAILY_LIMIT, TOTAL_LIMIT
  menu_item_id    uuid REFERENCES menu_items(id),
  esb_receipt_no  text,                           -- kunjungan: opsional
  bill_amount_idr bigint,                         -- kunjungan: opsional
  local_date      date NOT NULL,                  -- tanggal WIB
  block_snapshot  jsonb,                          -- isi blok saat klaim
  created_at      timestamptz NOT NULL DEFAULT now(),
  -- Koreksi: admin outlet dalam 15 menit, setelah itu hanya superadmin.
  -- Tidak dihapus; diberi status batal dan kuota hari itu kembali.
  cancelled_at    timestamptz,
  cancelled_by    uuid REFERENCES staff_accounts(id),
  cancel_reason   text,
  CHECK (cancelled_at IS NULL OR cancel_reason IS NOT NULL),
  CHECK (result = 'success' OR reject_code IS NOT NULL)
);
CREATE INDEX usage_quota ON usage_logs (assignment_id, block_id, local_date)
  WHERE result = 'success' AND cancelled_at IS NULL;
CREATE INDEX usage_member_history ON usage_logs (member_id, created_at DESC);

-- Token QR hanya boleh dipakai sekali (klaim, kunjungan, atau check-in).
CREATE TABLE qr_token_uses (
  device_id   uuid NOT NULL REFERENCES member_devices(id),
  time_step   bigint NOT NULL,
  used_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (device_id, time_step)
);

-- ---------------------------------------------------------------------
-- EVENT, UNDANGAN, RSVP, KEHADIRAN, MASUKAN EVENT
-- ---------------------------------------------------------------------
-- target: filter yang bisa digabung, mis.
--   {"all":true}  atau  {"outlet_ids":[...], "package_ids":[...], "member_ids":[...]}
CREATE TABLE events (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title                   text NOT NULL,
  description             text NOT NULL,
  image_path              text,
  outlet_id               uuid NOT NULL REFERENCES outlets(id),
  starts_at               timestamptz NOT NULL,
  ends_at                 timestamptz NOT NULL,
  seat_quota              int NOT NULL CHECK (seat_quota > 0),   -- tamu ikut dihitung
  rsvp_deadline           timestamptz NOT NULL,
  guests_allowed          int NOT NULL DEFAULT 0 CHECK (guests_allowed >= 0),
  waitlist_cutoff_hours   int NOT NULL DEFAULT 24,               -- daftar tunggu berhenti naik
  target                  jsonb NOT NULL,
  status                  event_status NOT NULL DEFAULT 'draft',
  share_slug              text UNIQUE,                           -- link event untuk disalin
  created_by              uuid NOT NULL REFERENCES staff_accounts(id),
  published_at            timestamptz,
  created_at              timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  CHECK (rsvp_deadline <= starts_at)
);

-- Penerima undangan dibekukan saat event dipublikasikan. Member yang membuka
-- link event yang disalin superadmin ikut dicatat dengan source = 'link'.
CREATE TABLE event_invitations (
  event_id    uuid NOT NULL REFERENCES events(id),
  member_id   uuid NOT NULL REFERENCES members(id),
  source      text NOT NULL DEFAULT 'target' CHECK (source IN ('target', 'link')),
  invited_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, member_id)
);

-- Bisa diubah sampai batas RSVP. Daftar tunggu diurutkan waitlisted_at;
-- naik otomatis (transaksi yang mengunci baris event) bila ada yang batal,
-- sampai waitlist_cutoff_hours sebelum acara.
CREATE TABLE event_rsvps (
  event_id       uuid NOT NULL,
  member_id      uuid NOT NULL,
  response       rsvp_response NOT NULL,
  guests         int NOT NULL DEFAULT 0 CHECK (guests >= 0),
  responded_at   timestamptz NOT NULL DEFAULT now(),
  waitlisted_at  timestamptz,
  promoted_at    timestamptz,
  PRIMARY KEY (event_id, member_id),
  FOREIGN KEY (event_id, member_id) REFERENCES event_invitations(event_id, member_id),
  CHECK (response <> 'waitlisted' OR waitlisted_at IS NOT NULL)
);
CREATE INDEX event_waitlist ON event_rsvps (event_id, waitlisted_at) WHERE response = 'waitlisted';

-- Check-in oleh staff outlet event dengan QR member (mode "Check-in event").
-- Walk-in = datang tanpa RSVP hadir; tidak memakai kuota kursi.
CREATE TABLE event_attendance (
  event_id        uuid NOT NULL REFERENCES events(id),
  member_id       uuid NOT NULL REFERENCES members(id),
  kind            attendance_kind NOT NULL,
  guests_arrived  int NOT NULL DEFAULT 0,
  checked_in_at   timestamptz NOT NULL DEFAULT now(),
  checked_in_by   uuid NOT NULL REFERENCES staff_accounts(id),
  PRIMARY KEY (event_id, member_id)
);

CREATE TABLE event_questions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id   uuid NOT NULL REFERENCES events(id),
  type       question_type NOT NULL,
  label      text NOT NULL,                  -- "Nilai menu Nasi Bakar Rempah"
  options    jsonb,                          -- untuk 'choice'
  sort_order int NOT NULL DEFAULT 0
);

-- Form masukan hanya muncul untuk member yang hadir (dicek di server).
CREATE TABLE event_answers (
  question_id  uuid NOT NULL REFERENCES event_questions(id),
  member_id    uuid NOT NULL REFERENCES members(id),
  rating       int CHECK (rating BETWEEN 1 AND 5),
  answer_text  text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (question_id, member_id)
);

-- ---------------------------------------------------------------------
-- PENGUMUMAN, INBOX, PUSH
-- ---------------------------------------------------------------------
CREATE TABLE announcements (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title        text NOT NULL,
  body         text NOT NULL,
  image_path   text,
  target       jsonb NOT NULL,              -- sama dengan target event
  publish_at   timestamptz,
  send_push    boolean NOT NULL DEFAULT false,
  status       publish_status NOT NULL DEFAULT 'draft',
  created_by   uuid NOT NULL REFERENCES staff_accounts(id),
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- Inbox per member. Setiap push juga punya baris di sini, jadi member yang
-- menolak push tidak kehilangan informasi. Isi push tanpa data pribadi.
-- Push tidak dikirim 21.00-07.00 WIB: push_after digeser ke 07.00.
CREATE TABLE notifications (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id     uuid NOT NULL REFERENCES members(id),
  category      notif_category NOT NULL,
  title         text NOT NULL,
  body          text NOT NULL,
  link_path     text,
  source_type   text,                         -- 'assignment', 'event', 'announcement', ...
  source_id     uuid,
  dedupe_key    text,                         -- mis. 'expiry:H-5:<assignment_id>'
  created_at    timestamptz NOT NULL DEFAULT now(),
  read_at       timestamptz,
  want_push     boolean NOT NULL DEFAULT false,
  push_after    timestamptz,
  push_sent_at  timestamptz,
  UNIQUE (member_id, dedupe_key)
);
CREATE INDEX notifications_inbox ON notifications (member_id, created_at DESC);
CREATE INDEX notifications_push_queue ON notifications (push_after)
  WHERE want_push AND push_sent_at IS NULL;

-- ---------------------------------------------------------------------
-- MASUKAN UMUM
-- ---------------------------------------------------------------------
CREATE TABLE feedback (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id    uuid NOT NULL REFERENCES members(id),
  topic        feedback_topic NOT NULL,
  outlet_id    uuid REFERENCES outlets(id),
  rating       int CHECK (rating BETWEEN 1 AND 5),
  body         text NOT NULL,
  photo_path   text,
  status       feedback_status NOT NULL DEFAULT 'new',
  reply        text,                          -- balasan tampil di aplikasi member
  replied_by   uuid REFERENCES staff_accounts(id),
  replied_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- PENGATURAN, AUDIT, ESB (fase 3)
-- ---------------------------------------------------------------------
-- Teks undangan, teks notifikasi, versi kebijakan privasi, dsb.
CREATE TABLE app_settings (
  key         text PRIMARY KEY,
  value       jsonb NOT NULL,
  updated_by  uuid REFERENCES staff_accounts(id),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id     uuid REFERENCES staff_accounts(id),
  action       text NOT NULL,   -- package.publish, assignment.create, assignment.end,
                                -- payment.verify, usage.cancel, member.status, pin.reset, ...
  entity       text NOT NULL,
  entity_id    uuid,
  before_data  jsonb,
  after_data   jsonb,
  ip           inet,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE integration_outbox (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  target        text NOT NULL DEFAULT 'esb',
  operation     text NOT NULL,
  payload       jsonb NOT NULL,
  status        sync_status NOT NULL DEFAULT 'pending',
  attempts      int NOT NULL DEFAULT 0,
  next_try_at   timestamptz NOT NULL DEFAULT now(),
  last_error    text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE esb_transactions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  outlet_id       uuid NOT NULL REFERENCES outlets(id),
  receipt_no      text NOT NULL,
  member_id       uuid REFERENCES members(id),
  amount_idr      bigint,
  payload         jsonb NOT NULL,
  received_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (outlet_id, receipt_no)
);

-- ---------------------------------------------------------------------
-- KEAMANAN
-- ---------------------------------------------------------------------
-- Semua akses data lewat server Next.js (Prisma, role yang melewati RLS).
-- RLS dinyalakan tanpa policy agar kunci anon Supabase di browser tidak bisa
-- membaca tabel lewat Data API. Pembatasan peran dan outlet dicek di server
-- pada setiap query.
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

-- Audit log hanya boleh ditambah.
REVOKE UPDATE, DELETE ON audit_logs FROM PUBLIC;

-- ---------------------------------------------------------------------
-- JOB TERJADWAL (pg_cron, waktu UTC; WIB = UTC+7)
-- ---------------------------------------------------------------------
-- 00:05 WIB: status assignment dan bersih-bersih token.
SELECT cron.schedule('assignment-status', '5 17 * * *', $$
  UPDATE assignments SET status = 'expired'
   WHERE status = 'active' AND end_date IS NOT NULL
     AND end_date < (now() AT TIME ZONE 'Asia/Jakarta')::date;
  UPDATE assignments SET status = 'active'
   WHERE status = 'scheduled'
     AND start_date <= (now() AT TIME ZONE 'Asia/Jakarta')::date;
  DELETE FROM member_tokens WHERE expires_at < now() - interval '30 days';
$$);

-- 08:00 WIB: pengingat paket habis H-5 dan H-1 (inbox + push).
SELECT cron.schedule('expiry-reminders', '0 1 * * *', $$
  INSERT INTO notifications (member_id, category, title, body, link_path,
                             source_type, source_id, dedupe_key, want_push, push_after)
  SELECT a.member_id, 'package',
         'Paket kamu habis ' || (a.end_date - d.today) || ' hari lagi',
         'Perpanjang di outlet sebelum masa berlakunya berakhir.',
         '/paket/' || a.id, 'assignment', a.id,
         'expiry:H-' || (a.end_date - d.today) || ':' || a.id,
         COALESCE((m.notif_prefs->>'package')::boolean, true), now()
    FROM assignments a
    JOIN members m ON m.id = a.member_id
    CROSS JOIN (SELECT (now() AT TIME ZONE 'Asia/Jakarta')::date AS today) d
   WHERE a.status = 'active'
     AND a.end_date - d.today IN (5, 1)
  ON CONFLICT (member_id, dedupe_key) DO NOTHING;
$$);

-- 10:00 WIB: pengingat event H-1 untuk yang RSVP hadir.
SELECT cron.schedule('event-reminders', '0 3 * * *', $$
  INSERT INTO notifications (member_id, category, title, body, link_path,
                             source_type, source_id, dedupe_key, want_push, push_after)
  SELECT r.member_id, 'event', 'Besok: ' || e.title,
         'Sampai jumpa besok. Tunjukkan QR kamu saat datang.',
         '/undangan/' || e.id, 'event', e.id, 'event:H-1:' || e.id,
         COALESCE((m.notif_prefs->>'event')::boolean, true), now()
    FROM event_rsvps r
    JOIN events e  ON e.id = r.event_id
    JOIN members m ON m.id = r.member_id
   WHERE r.response = 'going' AND e.status = 'published'
     AND (e.starts_at AT TIME ZONE 'Asia/Jakarta')::date
       = (now() AT TIME ZONE 'Asia/Jakarta')::date + 1
  ON CONFLICT (member_id, dedupe_key) DO NOTHING;
$$);
-- Pengiriman push: Vercel Cron memanggil /api/cron/push tiap 5 menit, mengirim
-- baris want_push yang push_after-nya lewat, hanya antara 07.00-21.00 WIB.

-- ---------------------------------------------------------------------
-- STARTER TEMPLATE (semua dari 3 tipe blok)
-- ---------------------------------------------------------------------
INSERT INTO package_templates (code, name, description, default_config, default_blocks) VALUES
('daily_subscription', 'Langganan harian',
 'Satu klaim per hari pada hari dan jam tertentu. Contoh: Work Booster.',
 '{"duration_days":30,"price_idr":0}',
 '[{"type":"claim_quota","params":{"max_per_day":1,"max_total":null,"days":[1,2,3,4,5],"block_public_holidays":true,"time_from":"08:00","time_to":"16:00"}}]'),
('punch_card', 'Punch card',
 'Sejumlah klaim dalam masa berlaku. Contoh: 10 kopi dalam 60 hari.',
 '{"duration_days":60,"price_idr":0}',
 '[{"type":"claim_quota","params":{"max_per_day":2,"max_total":10,"days":[0,1,2,3,4,5,6],"block_public_holidays":false,"time_from":null,"time_to":null}}]'),
('free_item', 'Free item',
 'Satu item gratis, sekali pakai. Contoh: welcome drink.',
 '{"duration_days":14,"price_idr":0}',
 '[{"type":"claim_quota","params":{"max_per_day":1,"max_total":1,"days":[0,1,2,3,4,5,6],"block_public_holidays":false,"time_from":null,"time_to":null}}]'),
('privilege_package', 'Paket privilege',
 'Diskon + privilege yang ditampilkan ke staff saat scan. Contoh: Platinum, Gold, Silver.',
 '{"duration_days":null,"price_idr":0}',
 '[{"type":"discount","params":{"percent":20,"applies_to":"all"}},{"type":"privilege","params":{"text":"","area":null}}]'),
('outlet_discount', 'Diskon outlet',
 'Diskon persen untuk semua menu atau kategori tertentu.',
 '{"duration_days":30,"price_idr":0}',
 '[{"type":"discount","params":{"percent":10,"applies_to":"all"}}]');

-- Empat paket acuan (dirakit di pembuat paket, bukan seed):
--   Platinum  (Samsara Bogor) discount 20% + privilege "Bebas minimum charge di <area>"
--                             + privilege "Ruang VIP bebas jam"
--   Gold      (Samsara Bogor) discount 20% + privilege "Minimum charge berlaku" + "Ruang VIP aturan normal"
--   Silver    (Samsara Bogor) discount 10% + privilege "Minimum charge berlaku" + "Ruang VIP aturan normal"
--   Work Booster (<outlet menunggu keputusan>) <harga menunggu keputusan> / 30 hari,
--             claim_quota {"max_per_day":1,"days":[1..5],"block_public_holidays":true,
--                          "time_from":"08:00","time_to":"16:00"} + menu kopi pilihan
--   Platinum, Gold, Silver: self_service = false.
