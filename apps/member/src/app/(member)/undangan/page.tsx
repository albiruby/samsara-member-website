import type { Metadata } from "next";
import Link from "next/link";
import { fmtEventTime, placeLabel } from "@/lib/events";
import { requireMember } from "@/lib/member";
import { adminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Undangan · Samsara Membership" };
export const instant = false;

type Inv = {
  event_id: string;
  events: { id: string; title: string; starts_at: string; ends_at: string; rsvp_deadline: string; status: string; outlets: { name: string; city: string | null } };
};

const MY: Record<string, string> = { going: "Kamu hadir", waitlisted: "Daftar tunggu", not_going: "Tidak hadir" };

export default async function UndanganListPage() {
  const m = await requireMember();
  const db = adminClient();
  const [{ data }, { data: mine }] = await Promise.all([
    db.from("event_invitations").select("event_id, events!inner(id, title, starts_at, ends_at, rsvp_deadline, status, outlets(name, city))")
      .eq("member_id", m.id).in("events.status", ["published", "cancelled", "finished"]),
    db.from("event_rsvps").select("event_id, response").eq("member_id", m.id),
  ]);
  const invs = ((data ?? []) as unknown as Inv[]).map((i) => i.events).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const resp = new Map((mine ?? []).map((r) => [r.event_id, r.response]));
  const now = new Date().toISOString();
  const upcoming = invs.filter((e) => e.ends_at >= now && e.status === "published");
  const past = invs.filter((e) => !upcoming.includes(e)).reverse().slice(0, 20);

  const Item = ({ e }: { e: (typeof invs)[number] }) => (
    <li>
      <Link href={`/undangan/${e.id}`} className="grid grid-cols-[1fr_auto] items-baseline gap-4 py-4">
        <span>
          <b className={`block text-[17px] font-bold uppercase leading-tight ${e.status === "cancelled" ? "line-through" : ""}`}>{e.title}</b>
          <span className="text-sm text-on-surface-variant">{placeLabel(e.outlets)} · {fmtEventTime(e.starts_at, e.ends_at)}</span>
        </span>
        <span className={`label text-right ${resp.get(e.id) === "going" ? "text-[#2f5a34]" : !resp.get(e.id) && e.status === "published" && e.rsvp_deadline > now ? "label-accent" : ""}`}>
          {e.status === "cancelled" ? "Dibatalkan" : MY[resp.get(e.id) ?? ""] ?? (e.rsvp_deadline > now && e.status === "published" ? "Belum dijawab" : "")} →
        </span>
      </Link>
    </li>
  );

  return (
    <div className="wrap flex max-w-[860px] flex-col gap-6 pb-12 pt-6 md:pt-12">
      <header className="flex flex-col gap-2">
        <p className="label label-accent">Khusus member yang diundang</p>
        <h1 className="page-title">Undangan</h1>
      </header>
      <section className="m-card flex flex-col gap-2" aria-labelledby="akan">
        <h2 id="akan" className="section-title">Akan datang</h2>
        {upcoming.length === 0 ? <p className="lead">Belum ada undangan. Undangan event baru akan masuk ke inbox kamu.</p>
          : <ul className="lined">{upcoming.map((e) => <Item key={e.id} e={e} />)}</ul>}
      </section>
      {past.length > 0 && (
        <section className="m-card flex flex-col gap-2" aria-labelledby="lalu">
          <h2 id="lalu" className="section-title">Sebelumnya</h2>
          <ul className="lined text-on-surface-variant">{past.map((e) => <Item key={e.id} e={e} />)}</ul>
        </section>
      )}
    </div>
  );
}
