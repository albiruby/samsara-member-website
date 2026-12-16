import "server-only";
import { actionLabel, AUDIT_GROUPS, group } from "@/lib/audit-labels";
import { rejectMessage } from "@/lib/claims";
import type { Column } from "@/lib/csv";
import { addDays, wibToday } from "@/lib/dates";
import { TOPIC_LABEL } from "@/lib/feedback";
import { outletMembers } from "@/lib/member-list";
import { PAYMENT_METHOD, PAYMENT_STATUS } from "@/lib/payments";
import { wibNow } from "@/lib/quota";
import type { Staff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";

// Ekspor CSV untuk daftar di panel admin. Setiap data punya peran yang boleh dan batas outlet.
type Params = Record<string, string | undefined>;
type Dataset = {
  title: string; roles: ("admin" | "superadmin")[]; columns: Column[];
  rows: (staff: Staff, p: Params) => Promise<Record<string, unknown>[]>;
};

const MAX = 20000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/;
const wibDate = (iso: string) => wibNow(new Date(iso)).date;
const wibTime = (iso: string) => wibNow(new Date(iso)).time;
const clean = <T,>(v: T | null | undefined) => v ?? "";

export const EXPORTS: Record<string, Dataset> = {
  klaim: {
    title: "log-klaim", roles: ["admin", "superadmin"],
    columns: [["tanggal", "Tanggal"], ["jam", "Jam (WIB)"], ["outlet", "Outlet"], ["member", "Member"], ["aktivitas", "Aktivitas"], ["menu", "Menu"],
      ["paket", "Paket"], ["staff", "Staff"], ["hasil", "Hasil"], ["alasan", "Alasan ditolak"], ["struk", "No. struk"], ["nominal", "Nominal"], ["dibatalkan", "Dibatalkan"], ["alasan_batal", "Alasan batal"]],
    async rows(staff, p) {
      const today = wibToday();
      const to = DATE.test(p.to ?? "") ? p.to! : today;
      let from = DATE.test(p.from ?? "") ? p.from! : addDays(to, -29);
      if (from > to) from = to;
      if (from < addDays(to, -92)) from = addDays(to, -92); // maksimal ±3 bulan per ekspor
      let q = adminClient().from("usage_logs")
        .select(`created_at, kind, result, reject_code, esb_receipt_no, bill_amount_idr, cancelled_at, cancel_reason, assignment_id,
          outlets(name), members(name), menu_items(name), assignments(package_id, packages(name)), staff:staff_accounts!usage_logs_staff_id_fkey(id, name)`)
        .gte("local_date", from).lte("local_date", to).order("created_at", { ascending: false }).limit(MAX);
      const outlet = UUID.test(p.outlet ?? "") ? p.outlet! : null;
      if (staff.role !== "superadmin") q = q.eq("outlet_id", staff.outlet_id!);
      else if (outlet) q = q.eq("outlet_id", outlet);
      const { data } = await q;
      type L = { created_at: string; kind: string; result: string; reject_code: string | null; esb_receipt_no: string | null; bill_amount_idr: number | null;
        cancelled_at: string | null; cancel_reason: string | null; outlets: { name: string }; members: { name: string }; menu_items: { name: string } | null;
        assignments: { package_id: string; packages: { name: string } } | null; staff: { id: string; name: string } };
      return ((data ?? []) as unknown as L[])
        .filter((l) => (!UUID.test(p.paket ?? "") || l.assignments?.package_id === p.paket) && (!UUID.test(p.staff ?? "") || l.staff.id === p.staff))
        .map((l) => ({
          tanggal: wibDate(l.created_at), jam: wibTime(l.created_at), outlet: l.outlets.name, member: l.members.name,
          aktivitas: l.kind === "visit" ? "Kunjungan" : "Klaim", menu: clean(l.menu_items?.name), paket: clean(l.assignments?.packages.name),
          staff: l.staff.name, hasil: l.result === "rejected" ? "Ditolak" : l.cancelled_at ? "Dibatalkan" : "Berhasil",
          alasan: l.result === "rejected" ? rejectMessage(l.reject_code) : "", struk: clean(l.esb_receipt_no), nominal: clean(l.bill_amount_idr),
          dibatalkan: l.cancelled_at ? `${wibDate(l.cancelled_at)} ${wibTime(l.cancelled_at)}` : "", alasan_batal: clean(l.cancel_reason),
        }));
    },
  },

  member: {
    title: "member", roles: ["admin", "superadmin"],
    columns: [["nama", "Nama"], ["hp", "Nomor HP"], ["email", "Email"], ["lahir", "Tanggal lahir"], ["status", "Status"], ["bergabung", "Bergabung"],
      ["aktivasi", "Aktivasi"], ["membership", "Membership s.d."], ["paket", "Paket aktif"], ["outlet", "Diundang oleh outlet"]],
    async rows(staff) {
      const columns = "id, name, phone, email, birth_date, account_status, joined_at, activated_at, membership_valid_until, outlets!members_invited_outlet_id_fkey(name), assignments(status, packages(name))";
      // Admin outlet mengekspor daftar yang sama dengan yang ia lihat di halaman Member.
      const data = staff.role === "superadmin"
        ? (await adminClient().from("members").select(columns).order("name").limit(MAX)).data
        : (await outletMembers<{ id: string; name: string }>(columns, staff.outlet_id!, null, MAX)).rows.sort((a, b) => a.name.localeCompare(b.name));
      type M = { name: string; phone: string; email: string | null; birth_date: string | null; account_status: string; joined_at: string; activated_at: string | null;
        membership_valid_until: string | null; outlets: { name: string } | null; assignments: { status: string; packages: { name: string } }[] };
      return ((data ?? []) as unknown as M[]).map((m) => ({
        nama: m.name, hp: m.phone, email: clean(m.email), lahir: clean(m.birth_date), status: m.account_status === "blocked" ? "Diblokir" : m.activated_at ? "Aktif" : "Belum aktivasi",
        bergabung: wibDate(m.joined_at), aktivasi: m.activated_at ? wibDate(m.activated_at) : "", membership: m.membership_valid_until ?? "Tanpa batas",
        paket: m.assignments.filter((a) => a.status === "active" || a.status === "scheduled").map((a) => a.packages.name).join("; "), outlet: clean(m.outlets?.name),
      }));
    },
  },

  pembayaran: {
    title: "pembayaran", roles: ["superadmin"],
    columns: [["tanggal", "Tanggal bayar"], ["member", "Member"], ["outlet", "Outlet"], ["metode", "Metode"], ["nominal", "Nominal (Rp)"], ["status", "Status"], ["struk", "No. struk / ref"], ["catatan", "Catatan"]],
    async rows() {
      const { data } = await adminClient().from("payments")
        .select("paid_on, method, amount_idr, amount_note, esb_receipt_no, provider_ref, status, rejection_reason, members(name), outlets(name)")
        .order("paid_on", { ascending: false }).limit(MAX);
      type P = { paid_on: string; method: string; amount_idr: number; amount_note: string | null; esb_receipt_no: string | null; provider_ref: string | null;
        status: string; rejection_reason: string | null; members: { name: string }; outlets: { name: string } | null };
      return ((data ?? []) as unknown as P[]).map((x) => ({
        tanggal: x.paid_on, member: x.members.name, outlet: clean(x.outlets?.name), metode: PAYMENT_METHOD[x.method] ?? x.method, nominal: x.amount_idr, status: PAYMENT_STATUS[x.status] ?? x.status,
        struk: clean(x.esb_receipt_no ?? x.provider_ref), catatan: clean(x.rejection_reason ?? x.amount_note),
      }));
    },
  },

  paket: {
    title: "paket", roles: ["superadmin"],
    columns: [["nama", "Paket"], ["status", "Status"], ["versi", "Versi berjalan"], ["harga", "Harga (Rp)"], ["durasi", "Durasi (hari)"], ["outlet", "Outlet"], ["pemegang", "Pemegang aktif"]],
    async rows() {
      const db = adminClient();
      const [{ data: pk }, { data: active }, { data: outlets }] = await Promise.all([
        db.from("packages").select("id, name, status, current_version_id, package_versions!packages_current_version_fk(version_no, price_idr, duration_days, outlet_ids)").order("name"),
        db.from("assignments").select("package_id").eq("status", "active").limit(MAX),
        db.from("outlets").select("id, name"),
      ]);
      const names = new Map((outlets ?? []).map((o) => [o.id, o.name]));
      const held = new Map<string, number>();
      for (const a of active ?? []) held.set(a.package_id, (held.get(a.package_id) ?? 0) + 1);
      type K = { id: string; name: string; status: string; package_versions: { version_no: number; price_idr: number; duration_days: number | null; outlet_ids: string[] } | null };
      return ((pk ?? []) as unknown as K[]).map((k) => ({
        nama: k.name, status: k.status, versi: k.package_versions?.version_no ?? "", harga: k.package_versions?.price_idr ?? "",
        durasi: k.package_versions?.duration_days ?? "Tanpa batas", outlet: (k.package_versions?.outlet_ids ?? []).map((id) => names.get(id) ?? "?").join("; "), pemegang: held.get(k.id) ?? 0,
      }));
    },
  },

  masukan: {
    title: "masukan", roles: ["superadmin"],
    columns: [["tanggal", "Tanggal"], ["member", "Member"], ["topik", "Topik"], ["outlet", "Outlet"], ["rating", "Nilai"], ["isi", "Isi"], ["status", "Status"], ["balasan", "Balasan"]],
    async rows() {
      const { data } = await adminClient().from("feedback")
        .select("created_at, topic, rating, body, status, reply, members(name), outlets(name)").order("created_at", { ascending: false }).limit(MAX);
      type F = { created_at: string; topic: string; rating: number | null; body: string; status: string; reply: string | null; members: { name: string }; outlets: { name: string } | null };
      return ((data ?? []) as unknown as F[]).map((f) => ({
        tanggal: wibDate(f.created_at), member: f.members.name, topik: TOPIC_LABEL[f.topic] ?? f.topic, outlet: clean(f.outlets?.name), rating: clean(f.rating), isi: f.body, status: f.status, balasan: clean(f.reply),
      }));
    },
  },

  tim: {
    title: "tim", roles: ["superadmin"],
    columns: [["nama", "Nama"], ["peran", "Peran"], ["outlet", "Outlet"], ["email", "Email"], ["status", "Status"]],
    async rows() {
      const { data } = await adminClient().from("staff_accounts").select("name, role, email, status, outlets(name)").order("name").limit(MAX);
      type S = { name: string; role: string; email: string | null; status: string; outlets: { name: string } | null };
      return ((data ?? []) as unknown as S[]).map((s) => ({ nama: s.name, peran: s.role, outlet: s.outlets?.name ?? "Semua outlet", email: clean(s.email), status: s.status }));
    },
  },

  outlet: {
    title: "outlet", roles: ["superadmin"],
    columns: [["kode", "Kode"], ["nama", "Nama"], ["kota", "Kota"], ["alamat", "Alamat"], ["status", "Status"], ["esb", "Kode cabang ESB"]],
    async rows() {
      const { data } = await adminClient().from("outlets").select("code, name, city, address, status, esb_branch_code").order("name");
      return (data ?? []).map((o) => ({ kode: o.code, nama: o.name, kota: clean(o.city), alamat: clean(o.address), status: o.status, esb: clean(o.esb_branch_code) }));
    },
  },

  event: {
    title: "event", roles: ["superadmin"],
    columns: [["judul", "Event"], ["outlet", "Outlet"], ["tanggal", "Tanggal"], ["jam", "Jam (WIB)"], ["status", "Status"], ["kuota", "Kuota kursi"]],
    async rows() {
      const { data } = await adminClient().from("events").select("title, starts_at, status, seat_quota, outlets(name)").order("starts_at", { ascending: false }).limit(MAX);
      type E = { title: string; starts_at: string; status: string; seat_quota: number; outlets: { name: string } | null };
      return ((data ?? []) as unknown as E[]).map((e) => ({
        judul: e.title, outlet: clean(e.outlets?.name), tanggal: wibDate(e.starts_at), jam: wibTime(e.starts_at), status: e.status, kuota: e.seat_quota,
      }));
    },
  },

  pengumuman: {
    title: "pengumuman", roles: ["superadmin"],
    columns: [["judul", "Judul"], ["isi", "Isi"], ["status", "Status"], ["terbit", "Waktu terbit (WIB)"], ["push", "Push"], ["dibuat", "Dibuat"]],
    async rows() {
      const { data } = await adminClient().from("announcements").select("title, body, status, publish_at, send_push, created_at").order("created_at", { ascending: false }).limit(MAX);
      type N = { title: string; body: string; status: string; publish_at: string | null; send_push: boolean; created_at: string };
      return ((data ?? []) as N[]).map((n) => ({
        judul: n.title, isi: n.body, status: n.status, terbit: n.publish_at ? `${wibDate(n.publish_at)} ${wibTime(n.publish_at)}` : "",
        push: n.send_push ? "Ya" : "Tidak", dibuat: wibDate(n.created_at),
      }));
    },
  },

  menu: {
    title: "menu", roles: ["superadmin"],
    columns: [["outlet", "Outlet"], ["nama", "Menu"], ["kategori", "Kategori"], ["esb", "Kode menu ESB"], ["status", "Status"]],
    async rows() {
      const { data } = await adminClient().from("menu_items").select("name, category, esb_menu_code, is_active, outlets(name)").order("name").limit(MAX);
      type I = { name: string; category: string | null; esb_menu_code: string | null; is_active: boolean; outlets: { name: string } | null };
      return ((data ?? []) as unknown as I[]).map((i) => ({
        outlet: clean(i.outlets?.name), nama: i.name, kategori: clean(i.category), esb: clean(i.esb_menu_code), status: i.is_active ? "Aktif" : "Nonaktif",
      }));
    },
  },

  perangkat: {
    title: "perangkat", roles: ["superadmin"],
    columns: [["nama", "Perangkat"], ["outlet", "Outlet"], ["terdaftar", "Terdaftar"], ["aktif", "Terakhir aktif"], ["status", "Status"]],
    async rows() {
      const { data } = await adminClient().from("outlet_devices").select("label, registered_at, last_seen_at, revoked_at, outlets(name)").order("registered_at").limit(MAX);
      type D = { label: string; registered_at: string; last_seen_at: string | null; revoked_at: string | null; outlets: { name: string } | null };
      return ((data ?? []) as unknown as D[]).map((d) => ({
        nama: d.label, outlet: clean(d.outlets?.name), terdaftar: wibDate(d.registered_at),
        aktif: d.last_seen_at ? `${wibDate(d.last_seen_at)} ${wibTime(d.last_seen_at)}` : "", status: d.revoked_at ? "Dicabut" : "Aktif",
      }));
    },
  },

  audit: {
    title: "log-audit", roles: ["superadmin"],
    columns: [["waktu", "Waktu (WIB)"], ["pelaku", "Pelaku"], ["aktivitas", "Aktivitas"], ["kode", "Kode aksi"], ["kategori", "Kategori"], ["target", "Target"], ["detail", "Detail"]],
    async rows(_staff, p) {
      let q = adminClient().from("audit_logs").select("action, entity, entity_id, before_data, after_data, created_at, staff_accounts(name)")
        .order("id", { ascending: false }).limit(MAX);
      if (/^[a-z_]+$/.test(p.g ?? "") && p.g! in AUDIT_GROUPS) q = q.like("action", `${p.g}.%`);
      if (DATE.test(p.d ?? "")) q = q.gte("created_at", `${p.d}T00:00:00+07:00`).lt("created_at", `${addDays(p.d!, 1)}T00:00:00+07:00`);
      const { data } = await q;
      type A = { action: string; entity: string; entity_id: string | null; before_data: unknown; after_data: unknown; created_at: string; staff_accounts: { name: string } | null };
      return ((data ?? []) as unknown as A[]).map((a) => ({
        waktu: `${wibDate(a.created_at)} ${wibTime(a.created_at)}`, pelaku: a.staff_accounts?.name ?? "Sistem", aktivitas: actionLabel(a.action), kode: a.action,
        kategori: AUDIT_GROUPS[group(a.action)] ?? group(a.action), target: a.entity_id ? `${a.entity} ${a.entity_id}` : a.entity,
        detail: JSON.stringify({ sebelum: a.before_data ?? undefined, sesudah: a.after_data ?? undefined }),
      }));
    },
  },
};
