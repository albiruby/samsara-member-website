import "server-only";
import * as webpush from "web-push";
import { wibNow } from "@/lib/quota";
import { adminClient } from "@/lib/supabase/admin";

// Web Push: mengirim antrean notifications (want_push, push_sent_at kosong, push_after lewat).
// Tidak dikirim 21.00-07.00 WIB; baris tetap antre dan terkirim pagi hari.
export const SEND_FROM = "07:00";
export const SEND_UNTIL = "21:00";
const BATCH = 200;
const CONCURRENCY = 20;
const MAX_FAILS = 5;

export const pushConfigured = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
export const inSendWindow = (at = new Date()) => { const t = wibNow(at).time; return t >= SEND_FROM && t < SEND_UNTIL; };

type Due = { id: string; member_id: string; category: string; title: string; body: string; link_path: string | null };
type Sub = { id: string; member_id: string; endpoint: string; p256dh: string; auth_secret: string; failed_count: number };

// Isi push tampil di layar kunci: tanpa data pribadi. Balasan masukan diganti kalimat umum.
function payloadFor(n: Due) {
  const safe = n.category === "feedback" || n.category === "account";
  return JSON.stringify({
    title: safe ? "Samsara Membership" : n.title.slice(0, 80),
    body: safe ? "Ada kabar baru di inbox kamu." : n.body.slice(0, 140),
    url: n.link_path && n.link_path.startsWith("/") ? n.link_path : "/notifikasi",
    tag: n.id,
  });
}

export async function sendDuePush(): Promise<{ sent: number; failed: number; revoked: number; skipped: string | null }> {
  const none = { sent: 0, failed: 0, revoked: 0 };
  if (!pushConfigured()) return { ...none, skipped: "VAPID belum diisi" };
  if (!inSendWindow()) return { ...none, skipped: "jam tenang (21.00-07.00 WIB)" };
  webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? "https://samsara-member-website.vercel.app", process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);

  const db = adminClient();
  const nowIso = new Date().toISOString();
  const { data: due } = await db.from("notifications").select("id, member_id, category, title, body, link_path")
    .eq("want_push", true).is("push_sent_at", null).lte("push_after", nowIso).order("push_after").limit(BATCH);
  if (!due?.length) return { ...none, skipped: null };

  // Klaim barisnya dulu supaya dua pemanggilan cron yang tumpang tindih tidak mengirim ganda.
  const { data: claimed } = await db.from("notifications").update({ push_sent_at: nowIso })
    .in("id", due.map((d) => d.id)).is("push_sent_at", null).select("id");
  const mine = new Set((claimed ?? []).map((c) => c.id));
  const list = (due as Due[]).filter((d) => mine.has(d.id));
  if (!list.length) return { ...none, skipped: null };

  const memberIds = [...new Set(list.map((d) => d.member_id))];
  const [{ data: members }, { data: subs }] = await Promise.all([
    db.from("members").select("id, notif_prefs").in("id", memberIds),
    db.from("push_subscriptions").select("id, member_id, endpoint, p256dh, auth_secret, failed_count")
      .in("member_id", memberIds).is("revoked_at", null),
  ]);
  const prefs = new Map((members ?? []).map((m) => [m.id, (m.notif_prefs ?? {}) as Record<string, boolean>]));
  const byMember = new Map<string, Sub[]>();
  for (const s of (subs ?? []) as Sub[]) byMember.set(s.member_id, [...(byMember.get(s.member_id) ?? []), s]);

  const jobs: { sub: Sub; body: string }[] = [];
  for (const n of list) {
    if (prefs.get(n.member_id)?.[n.category] === false) continue;
    const body = payloadFor(n);
    for (const sub of byMember.get(n.member_id) ?? []) jobs.push({ sub, body });
  }

  let sent = 0, failed = 0, revoked = 0;
  for (let i = 0; i < jobs.length; i += CONCURRENCY) {
    await Promise.all(jobs.slice(i, i + CONCURRENCY).map(async ({ sub, body }) => {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth_secret } }, body, { TTL: 12 * 3600 });
        sent++;
        await db.from("push_subscriptions").update({ last_success_at: new Date().toISOString(), failed_count: 0 }).eq("id", sub.id);
      } catch (e) {
        failed++;
        const code = (e as { statusCode?: number }).statusCode;
        const gone = code === 404 || code === 410 || sub.failed_count + 1 >= MAX_FAILS;
        if (gone) revoked++;
        await db.from("push_subscriptions").update({
          failed_count: sub.failed_count + 1, ...(gone ? { revoked_at: new Date().toISOString() } : {}),
        }).eq("id", sub.id);
      }
    }));
  }
  return { sent, failed, revoked, skipped: null };
}
