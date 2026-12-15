import { CheckCircle2, Clock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { placeLabel } from "@/lib/events";
import { requireMember } from "@/lib/member";
import { adminClient } from "@/lib/supabase/admin";
import { mediaUrl } from "@/lib/upload";

export const metadata: Metadata = { title: "Undangan · Samsara Membership" };
export const instant = false;

type Ev = {
  id: string; title: string; starts_at: string; ends_at: string; rsvp_deadline: string; status: string;
  image_path: string | null; seat_quota: number | null; outlets: { name: string; city: string | null };
};

const TZ = "Asia/Jakarta";
const dayTime = (iso: string) => {
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat("id-ID", { weekday: "short", day: "numeric", month: "short", timeZone: TZ }).format(d);
  const t = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ }).format(d);
  return `${day} · ${t} WIB`;
};
const shortDate = (iso: string) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: TZ }).format(new Date(iso));

export default async function UndanganListPage({ searchParams }: PageProps<"/undangan">) {
  const m = await requireMember();
  const tab = (await searchParams).tab === "selesai" ? "selesai" : "akan";
  const db = adminClient();
  const [{ data }, { data: mine }] = await Promise.all([
    db.from("event_invitations").select("event_id, events!inner(id, title, starts_at, ends_at, rsvp_deadline, status, image_path, seat_quota, outlets(name, city))")
      .eq("member_id", m.id).in("events.status", ["published", "cancelled", "finished"]),
    db.from("event_rsvps").select("event_id, response").eq("member_id", m.id),
  ]);
  const invs = ((data ?? []) as unknown as { events: Ev }[]).map((i) => i.events).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const resp = new Map((mine ?? []).map((r) => [r.event_id, r.response]));
  const now = new Date().toISOString();
  const upcoming = invs.filter((e) => e.ends_at >= now && e.status === "published");
  const past = invs.filter((e) => !upcoming.includes(e)).reverse().slice(0, 20);

  // Sisa kursi event yang masih buka (kursi terpakai termasuk tamu).
  const open = upcoming.filter((e) => e.seat_quota && !resp.get(e.id) && e.rsvp_deadline > now).map((e) => e.id);
  const seatsUsed = new Map<string, number>();
  if (open.length) {
    const { data: rs } = await db.from("event_rsvps").select("event_id, guests").eq("response", "going").in("event_id", open);
    for (const r of rs ?? []) seatsUsed.set(r.event_id, (seatsUsed.get(r.event_id) ?? 0) + 1 + r.guests);
  }

  const tabClass = "border-b-2 py-3 text-center text-sm font-semibold transition-colors";
  return (
    <>
      <PageHeader title="Undangan Event" right={<span className="samsara-mono-label shrink-0 text-brass">Samsara Group</span>} />
      <nav aria-label="Pilih undangan" className="border-b border-hairline">
        <div className="m-wrap grid grid-cols-2">
          <Link href="/undangan" aria-current={tab === "akan" ? "page" : undefined}
            className={`${tabClass} ${tab === "akan" ? "border-pine text-pine" : "border-transparent text-muted"}`}>Akan Datang ({upcoming.length})</Link>
          <Link href="/undangan?tab=selesai" aria-current={tab === "selesai" ? "page" : undefined}
            className={`${tabClass} ${tab === "selesai" ? "border-pine text-pine" : "border-transparent text-muted"}`}>Selesai</Link>
        </div>
      </nav>

      <div className="m-wrap pt-5">
        {tab === "akan" ? (
          upcoming.length === 0 ? (
            <p className="samsara-card p-4 text-sm text-muted">Belum ada undangan. Undangan event baru akan masuk ke inbox kamu.</p>
          ) : (
            <ul className="grid gap-4 md:grid-cols-2 md:items-start lg:grid-cols-3 xl:grid-cols-4">
              {upcoming.map((e) => {
                const r = resp.get(e.id);
                const rsvpOpen = e.rsvp_deadline > now;
                const img = mediaUrl(e.image_path);
                const left = e.seat_quota ? Math.max(0, e.seat_quota - (seatsUsed.get(e.id) ?? 0)) : null;
                const pill = r === "going" ? "Sudah RSVP" : r === "waitlisted" ? "Daftar tunggu" : r === "not_going" ? "Tidak hadir"
                  : !rsvpOpen ? "RSVP ditutup" : left !== null && open.includes(e.id) ? (left ? `Terbuka · ${left} kursi tersisa` : "Kursi penuh · daftar tunggu") : "Terbuka";
                const toneOk = r === "going" || (!r && rsvpOpen);
                return (
                  <li key={e.id}>
                    <article className="samsara-card overflow-hidden">
                      {img && (
                        <div className="m-photo aspect-[16/9]">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={img} alt="" decoding="async" />
                        </div>
                      )}
                      <div className="flex flex-col gap-2.5 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className={`samsara-mono-label inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium ${toneOk ? "bg-pine-soft text-pine" : "bg-brass-soft text-brass"}`}>
                            {r === "going" ? <CheckCircle2 className="size-3.5" aria-hidden="true" /> : r === "waitlisted" ? <Clock className="size-3.5" aria-hidden="true" /> : null}
                            {pill}
                          </span>
                          {img ? null : <span className="samsara-mono-label text-brass">{dayTime(e.starts_at)}</span>}
                        </div>
                        {img && <p className="samsara-mono-label text-brass">{dayTime(e.starts_at)}</p>}
                        <h2 className="font-display text-lg font-bold tracking-tight">{e.title}</h2>
                        <p className="text-sm text-muted">
                          {placeLabel(e.outlets)} · {r === "going" ? "Tunjukkan QR saat check-in" : !r && rsvpOpen ? `RSVP s.d. ${shortDate(e.rsvp_deadline)}` : `Selesai ${dayTime(e.ends_at)}`}
                        </p>
                        <Link href={`/undangan/${e.id}`} className={`mt-2 w-full ${!r && rsvpOpen ? "samsara-btn-primary" : "samsara-btn-outline"}`}>
                          {!r && rsvpOpen ? "Konfirmasi Hadir (RSVP)" : r === "going" ? "Lihat Tiket Check-in →" : "Lihat detail →"}
                        </Link>
                      </div>
                    </article>
                  </li>
                );
              })}
            </ul>
          )
        ) : past.length === 0 ? (
          <p className="samsara-card p-4 text-sm text-muted">Belum ada event yang selesai.</p>
        ) : (
          <ul className="samsara-card divide-y divide-hairline">
            {past.map((e) => (
              <li key={e.id}>
                <Link href={`/undangan/${e.id}`} className="flex items-center justify-between gap-3 p-4">
                  <span className="min-w-0">
                    <span className="samsara-mono-label block text-muted">{dayTime(e.starts_at)}</span>
                    <span className={`mt-1 block truncate text-sm font-bold ${e.status === "cancelled" ? "line-through" : ""}`}>{e.title}</span>
                    <span className="block truncate text-xs text-muted">{placeLabel(e.outlets)}</span>
                  </span>
                  <span className={`samsara-mono-label shrink-0 rounded-md px-2 py-0.5 !text-[10px] ${e.status === "cancelled" ? "bg-canvas text-muted" : resp.get(e.id) === "going" ? "bg-brass-soft text-brass" : "bg-canvas text-muted"}`}>
                    {e.status === "cancelled" ? "Dibatalkan" : resp.get(e.id) === "going" ? "Hadir" : "Selesai"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
