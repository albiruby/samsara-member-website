import "server-only";
import * as webpush from "web-push";
import { queueCutoff, sendableIds } from "@/lib/push-queue";
import { wibNow } from "@/lib/quota";
import { adminClient } from "@/lib/supabase/admin";
import { safeInternalPath } from "@/lib/safe-path";

// Web Push: mengirim antrean notifications (want_push, push_sent_at kosong, push_after lewat).
// Tidak dikirim 21.00-07.00 WIB; baris tetap antre dan terkirim pagi hari maksimal 6 jam.
export const SEND_FROM = "07:00";
export const SEND_UNTIL = "21:00";
const BATCH = 200;
const CONCURRENCY = 20;
const MAX_FAILS = 5;

export const pushConfigured = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
export const inSendWindow = (at = new Date()) => { const t = wibNow(at).time; return t >= SEND_FROM && t < SEND_UNTIL; };

type Due = { id: string; member_id: string; category: string; title: string; body: string; link_path: string | null };
type Sub = { id: string; member_id: string; endpoint: string; p256dh: string; auth_secret: string; failed_count: number };

function configureVapid() {
  webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? "https://samsara-member-website.vercel.app", process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
}

// Isi push tampil di layar kunci: tanpa data pribadi. Balasan masukan diganti kalimat umum.
function payloadFor(n: Due) {
  const safe = n.category === "feedback" || n.category === "account";
  return JSON.stringify({
    title: safe ? "Samsara Membership" : n.title.slice(0, 80),
    body: safe ? "Ada kabar baru di inbox kamu." : n.body.slice(0, 140),
    url: safeInternalPath(n.link_path, "/notifikasi"),
    tag: n.id,
  });
}

// Kirim satu payload ke satu langganan; catat sukses/gagal dan cabut yang sudah mati.
async function deliver(sub: Sub, body: string, ttl: number): Promise<"sent" | "failed" | "revoked"> {
  const db = adminClient();
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth_secret } }, body, { TTL: ttl });
    await db.from("push_subscriptions").update({ last_success_at: new Date().toISOString(), failed_count: 0 }).eq("id", sub.id);
    return "sent";
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode;
    const gone = code === 404 || code === 410 || sub.failed_count + 1 >= MAX_FAILS;
    await db.from("push_subscriptions").update({
      failed_count: sub.failed_count + 1, ...(gone ? { revoked_at: new Date().toISOString() } : {}),
    }).eq("id", sub.id);
    return gone ? "revoked" : "failed";
  }
}

export async function sendDuePush(): Promise<{ sent: number; failed: number; revoked: number; expired: number; skipped: string | null }> {
  const none = { sent: 0, failed: 0, revoked: 0, expired: 0 };
  if (!pushConfigured()) return { ...none, skipped: "VAPID belum diisi" };
  if (!inSendWindow()) return { ...none, skipped: "jam tenang (21.00-07.00 WIB)" };
  configureVapid();

  const db = adminClient();
  const now = new Date();
  const nowIso = now.toISOString();
  const cutoff = queueCutoff(now);

  // Kabar lebih dari 6 jam tidak dikirim lagi. Tandai selesai supaya antrean
  // tidak menumpuk dan tidak ada notifikasi basi yang muncul tiba-tiba.
  const { data: expiredRows } = await db.from("notifications").update({ push_sent_at: nowIso })
    .eq("want_push", true).is("push_sent_at", null).lt("push_after", cutoff).select("id");
  const expired = expiredRows?.length ?? 0;

  const { data: due } = await db.from("notifications").select("id, member_id, category, title, body, link_path")
    .eq("want_push", true).is("push_sent_at", null).gte("push_after", cutoff).lte("push_after", nowIso)
    .order("push_after").limit(BATCH);
  if (!due?.length) return { ...none, expired, skipped: null };

  const memberIds = [...new Set((due as Due[]).map((d) => d.member_id))];
  const [{ data: members }, { data: subs }] = await Promise.all([
    db.from("members").select("id, notif_prefs").in("id", memberIds),
    db.from("push_subscriptions").select("id, member_id, endpoint, p256dh, auth_secret, failed_count")
      .in("member_id", memberIds).is("revoked_at", null),
  ]);
  const prefs = new Map((members ?? []).map((m) => [m.id, (m.notif_prefs ?? {}) as Record<string, boolean>]));
  const byMember = new Map<string, Sub[]>();
  for (const s of (subs ?? []) as Sub[]) byMember.set(s.member_id, [...(byMember.get(s.member_id) ?? []), s]);

  // Hanya klaim kabar milik member yang punya perangkat aktif. Kabar member
  // tanpa perangkat dibiarkan mengantre (maksimal 6 jam) dan tidak ditandai
  // terkirim, supaya HP yang baru mendaftar tetap menerima kabar terbaru.
  const ids = sendableIds(due as Due[], byMember.keys());
  if (!ids.length) return { ...none, expired, skipped: "belum ada perangkat aktif" };

  // Klaim barisnya dulu supaya dua pemanggilan cron yang tumpang tindih tidak mengirim ganda.
  const { data: claimed } = await db.from("notifications").update({ push_sent_at: nowIso })
    .in("id", ids).is("push_sent_at", null).select("id");
  const mine = new Set((claimed ?? []).map((c) => c.id));
  const list = (due as Due[]).filter((d) => mine.has(d.id));
  if (!list.length) return { ...none, expired, skipped: null };

  const jobs: { sub: Sub; body: string }[] = [];
  for (const n of list) {
    if (prefs.get(n.member_id)?.[n.category] === false) continue;
    const body = payloadFor(n);
    for (const sub of byMember.get(n.member_id) ?? []) jobs.push({ sub, body });
  }

  let sent = 0, failed = 0, revoked = 0;
  for (let i = 0; i < jobs.length; i += CONCURRENCY) {
    const results = await Promise.all(jobs.slice(i, i + CONCURRENCY).map(({ sub, body }) => deliver(sub, body, 12 * 3600)));
    for (const r of results) {
      if (r === "sent") sent++;
      else { failed++; if (r === "revoked") revoked++; }
    }
  }
  return { sent, failed, revoked, expired, skipped: null };
}

// Kirim satu notifikasi percobaan ke semua HP terdaftar milik satu member.
// Sengaja tidak mengikuti jam tenang: member menekan tombolnya sendiri.
export async function sendTestToMember(memberId: string): Promise<{ ok: boolean; sent: number; failed: number; error?: string }> {
  if (!pushConfigured()) return { ok: false, sent: 0, failed: 0, error: "Notifikasi push belum diaktifkan oleh Samsara." };
  configureVapid();
  const db = adminClient();
  const { data: subs } = await db.from("push_subscriptions")
    .select("id, member_id, endpoint, p256dh, auth_secret, failed_count")
    .eq("member_id", memberId).is("revoked_at", null);
  if (!subs?.length) return { ok: false, sent: 0, failed: 0, error: "Belum ada HP yang terdaftar. Aktifkan notifikasi dulu di HP ini." };

  const body = JSON.stringify({
    title: "Samsara Membership",
    body: "Notifikasi percobaan. Kalau ini muncul, notifikasi HP kamu sudah jalan.",
    url: "/notifikasi",
    tag: `tes-${Date.now()}`,
  });

  let sent = 0, failed = 0;
  for (const sub of subs as Sub[]) {
    const r = await deliver(sub, body, 10 * 60);
    if (r === "sent") sent++; else failed++;
  }
  if (!sent) return { ok: false, sent, failed, error: "Notifikasi tes gagal dikirim. Matikan lalu aktifkan lagi notifikasi di HP ini." };
  return { ok: true, sent, failed };
}
