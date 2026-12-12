import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { EVENT_SELECT, EVENT_STATUS_LABEL, fmtEventTime, placeLabel, type EventRow } from "@/lib/events";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { targetOptions } from "@/lib/target";
import { saveEvent } from "./actions";
import { EventFields } from "./event-fields";

export const metadata: Metadata = { title: "Event · Admin Samsara", robots: { index: false } };
export const instant = false;

export default async function EventPage() {
  await requireStaff(["superadmin"]);
  const db = adminClient();
  const [{ data }, opts, { data: rsvps }] = await Promise.all([
    db.from("events").select(EVENT_SELECT).order("starts_at", { ascending: false }).limit(60),
    targetOptions(),
    db.from("event_rsvps").select("event_id, response, guests").eq("response", "going"),
  ]);
  const events = (data ?? []) as unknown as EventRow[];
  const seats = new Map<string, number>();
  for (const r of rsvps ?? []) seats.set(r.event_id, (seats.get(r.event_id) ?? 0) + 1 + r.guests);

  return (
    <div className="flex flex-col gap-12">
      <header className="flex flex-col gap-2">
        <h1 className="page-title">Event</h1>
        <p className="lead max-w-2xl">
          Buat sebagai draf, lalu publikasikan: undangan masuk inbox member target, mereka RSVP di aplikasi, dan staff
          check-in di menu Check-in atau layar kasir.
        </p>
      </header>

      <section className="card flex flex-col gap-2 p-5 md:p-6" aria-labelledby="daftar">
        <h2 id="daftar" className="section-title">Semua event</h2>
        {events.length === 0 && <p className="text-on-surface-variant">Belum ada event.</p>}
        <ul className="lined">
          {events.map((e) => (
            <li key={e.id}>
              <Link href={`/admin/event/${e.id}`} className="grid gap-1 py-4 hover:bg-surface-low md:grid-cols-[1fr_auto] md:items-baseline md:gap-6">
                <span>
                  <b className={`font-semibold ${e.status === "cancelled" ? "line-through" : ""}`}>{e.title}</b>
                  <span className="block text-sm text-on-surface-variant">{placeLabel(e.outlets)} · {fmtEventTime(e.starts_at, e.ends_at)}</span>
                </span>
                <span className="label">{EVENT_STATUS_LABEL[e.status]}{e.status === "published" ? ` · ${seats.get(e.id) ?? 0}/${e.seat_quota} kursi` : ""}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="card flex max-w-3xl flex-col gap-4 p-5 md:p-6" aria-labelledby="baru">
        <h2 id="baru" className="section-title">Event baru</h2>
        <ActionForm action={saveEvent} submit="Simpan draf"><EventFields opts={opts} /></ActionForm>
      </section>
    </div>
  );
}
