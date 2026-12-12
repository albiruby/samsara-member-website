import "server-only";
import type { Actor } from "@/lib/actor";
import { rejectMessage } from "@/lib/claims";
import { normalizePhone } from "@/lib/phone";
import { readSession, signSession, verifyCode, verifyQr, type Verified } from "@/lib/scan";
import { adminClient } from "@/lib/supabase/admin";

// Check-in event: scan QR member (atau kode manual) -> lihat RSVP -> konfirmasi
// jumlah tamu. Member tanpa RSVP tetap bisa masuk sebagai walk-in.
export type TodayEvent = { id: string; title: string; outletId: string; outlet: string; startsAt: string; quota: number; arrived: number; guestsAllowed: number };
export type CheckinFound = {
  session: string; eventId: string; name: string; phoneTail: string;
  rsvp: "going" | "waitlisted" | "not_going" | null; guests: number; maxGuests: number; already: string | null;
};
export type CheckinLookup = { found: CheckinFound } | { error: string };
export type CheckinDone = { ok: true; name: string; kind: "rsvp" | "walk_in"; guests: number } | { ok: false; error: string };

// Event yang jendela check-in-nya terbuka sekarang (3 jam sebelum mulai s.d. 2 jam setelah selesai).
export async function openEvents(outletIds: string[] | null): Promise<TodayEvent[]> {
  const now = Date.now();
  let q = adminClient().from("events")
    .select("id, title, outlet_id, starts_at, seat_quota, guests_allowed, outlets(name, city), event_attendance(guests_arrived)")
    .eq("status", "published")
    .lte("starts_at", new Date(now + 3 * 3600e3).toISOString())
    .gte("ends_at", new Date(now - 2 * 3600e3).toISOString())
    .order("starts_at");
  if (outletIds) q = q.in("outlet_id", outletIds);
  const { data } = await q;
  return (data ?? []).map((e) => {
    const o = e.outlets as unknown as { name: string; city: string | null };
    const att = (e.event_attendance ?? []) as { guests_arrived: number }[];
    return {
      id: e.id, title: e.title, outletId: e.outlet_id, outlet: o.city ? `${o.name} ${o.city}` : o.name, startsAt: e.starts_at,
      quota: e.seat_quota, guestsAllowed: e.guests_allowed, arrived: att.reduce((n, a) => n + 1 + a.guests_arrived, 0),
    };
  });
}

async function eventFor(actor: Actor, eventId: string) {
  if (!/^[0-9a-f-]{36}$/.test(eventId)) return null;
  const { data } = await adminClient().from("events").select("id, outlet_id, guests_allowed, status").eq("id", eventId).maybeSingle();
  return data && data.status === "published" && actor.outletOk(data.outlet_id) ? data : null;
}

export async function checkinLookupAs(actor: Actor, eventId: string, input: { qr?: string; phone?: string; code?: string }): Promise<CheckinLookup> {
  const ev = await eventFor(actor, String(eventId));
  if (!ev) return { error: "Event tidak ditemukan atau tidak bisa dipakai di perangkat ini." };
  let v: Verified;
  if (input.qr) v = await verifyQr(String(input.qr).slice(0, 200));
  else {
    const phone = normalizePhone(String(input.phone ?? ""));
    const code = String(input.code ?? "").replace(/\D/g, "");
    if (!phone || code.length !== 6) return { error: "Isi nomor HP dan kode 6 angka." };
    v = await verifyCode(phone, code);
  }
  if (!v.ok) return { error: rejectMessage(v.code) };

  const db = adminClient();
  const [{ data: m }, { data: r }, { data: att }] = await Promise.all([
    db.from("members").select("id, name, phone, account_status").eq("id", v.memberId).maybeSingle(),
    db.from("event_rsvps").select("response, guests").eq("event_id", ev.id).eq("member_id", v.memberId).maybeSingle(),
    db.from("event_attendance").select("checked_in_at").eq("event_id", ev.id).eq("member_id", v.memberId).maybeSingle(),
  ]);
  if (!m || m.account_status !== "active") return { error: rejectMessage("MEMBER_BLOCKED") };
  const time = att ? new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(new Date(att.checked_in_at)) : null;
  return {
    found: {
      session: signSession(m.id, ev.id, actor.staff.id), eventId: ev.id, name: m.name, phoneTail: m.phone.slice(-4),
      rsvp: (r?.response as CheckinFound["rsvp"]) ?? null, guests: r?.guests ?? 0,
      maxGuests: Math.max(ev.guests_allowed, r?.guests ?? 0), already: time,
    },
  };
}

export async function checkinConfirmAs(actor: Actor, session: string, guestsInput: number): Promise<CheckinDone> {
  const s = readSession(String(session), actor.staff.id);
  if (!s) return { ok: false, error: "Sesi habis. Scan ulang QR member." };
  const ev = await eventFor(actor, s.o);
  if (!ev) return { ok: false, error: "Event tidak aktif." };
  const guests = Math.max(0, Math.min(20, Math.floor(Number(guestsInput) || 0)));
  const db = adminClient();
  const { data, error } = await db.rpc("event_checkin", { p_event: ev.id, p_member: s.m, p_staff: actor.staff.id, p_guests: guests });
  if (error) {
    if (!error.message.startsWith("CHECKIN: ")) console.error("check-in gagal", error);
    return { ok: false, error: error.message.startsWith("CHECKIN: ") ? error.message.slice(9) : "Check-in belum tercatat. Coba lagi." };
  }
  const { data: m } = await db.from("members").select("name").eq("id", s.m).maybeSingle();
  return { ok: true, name: m?.name ?? "", kind: (data as { kind: "rsvp" | "walk_in" }).kind, guests };
}
