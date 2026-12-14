import type { Metadata } from "next";
import Link from "next/link";
import { SelectableRow, SelectionProvider, SelectionToolbar } from "@/components/selection";
import { EVENT_SELECT, EVENT_STATUS_LABEL, fmtEventTime, placeLabel, type EventRow } from "@/lib/events";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { targetOptions } from "@/lib/target";
import { deleteEvents, saveEvent } from "./actions";
import { EventCreateForm } from "./event-create-form";
import { EventFields } from "./event-fields";

export const metadata: Metadata = { title: "Event · Admin Samsara", robots: { index: false } };
export const instant = false;

const TONE: Record<string, string> = {
  draft: "bg-amber-50 text-amber-900",
  published: "bg-emerald-50 text-emerald-800",
  cancelled: "bg-red-50 text-error",
  finished: "bg-stone-100 text-stone-600",
};

const TABS = [
  { key: "", label: "Semua" },
  { key: "draft", label: "Draf" },
  { key: "published", label: "Aktif" },
] as const;

export default async function EventPage({ searchParams }: PageProps<"/admin/event">) {
  await requireStaff(["superadmin"]);
  const sp = await searchParams;
  const tab = typeof sp.status === "string" ? sp.status : "";
  const db = adminClient();
  const [{ data }, opts, { data: rsvps }] = await Promise.all([
    db.from("events").select(EVENT_SELECT).order("starts_at", { ascending: false }).limit(60),
    targetOptions(),
    db.from("event_rsvps").select("event_id, response, guests").eq("response", "going"),
  ]);
  const events = (data ?? []) as unknown as EventRow[];
  const seats = new Map<string, number>();
  for (const r of rsvps ?? []) seats.set(r.event_id, (seats.get(r.event_id) ?? 0) + 1 + r.guests);

  const visible = tab ? events.filter((e) => e.status === tab) : events;
  const counts: Record<string, number> = {
    "": events.length,
    draft: events.filter((e) => e.status === "draft").length,
    published: events.filter((e) => e.status === "published").length,
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-2">
          <p className="label label-accent">Acara member</p>
          <h1 className="page-title">Event</h1>
          <p className="lead max-w-2xl">
            Buat sebagai draf lalu publikasikan: undangan masuk inbox member target, mereka RSVP di aplikasi, dan staff
            check-in di menu Check-in atau layar kasir.
          </p>
        </div>
        <a href="#event-baru" className="btn btn-dark !w-auto px-5">+ Event baru</a>
      </header>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <section className="card flex min-w-0 flex-col gap-4 p-5 md:p-6" aria-label="Daftar event">
          <SelectionProvider key={tab} action={deleteEvents}>
            <SelectionToolbar title="Daftar event" ids={visible.map((e) => e.id)}
              note="Event yang sudah punya riwayat RSVP atau kehadiran tidak bisa dihapus dan akan dilewati. Tindakan ini tidak bisa dibatalkan." />

            <nav aria-label="Filter event" className="flex flex-wrap gap-2">
              {TABS.map((t) => (
                <Link key={t.key} href={t.key ? `/admin/event?status=${t.key}` : "/admin/event"}
                  aria-current={tab === t.key ? "page" : undefined}
                  className={`admin-chip !min-h-9 px-3 text-[13px] font-semibold ${tab === t.key ? "!border-primary !bg-primary !text-white" : ""}`}>
                  {t.label} <span className="ml-1 tabular-nums opacity-70">{counts[t.key]}</span>
                </Link>
              ))}
            </nav>

            {visible.length === 0 ? (
              <div className="flex flex-col items-start gap-2 rounded-xl border border-dashed border-outline-variant bg-surface-low px-5 py-8">
                <p className="font-semibold">{tab === "draft" ? "Belum ada event draf." : tab === "published" ? "Belum ada event aktif." : "Belum ada event."}</p>
                <p className="text-sm text-on-surface-variant">Mulai dari panel Event baru di sebelah kanan.</p>
                <a href="#event-baru" className="text-link !min-h-8 text-sm">Isi form event</a>
              </div>
            ) : (
              <ul className="flex flex-col gap-2">
                {visible.map((e) => {
                  const used = seats.get(e.id) ?? 0;
                  return (
                    <SelectableRow key={e.id} id={e.id} title={e.title}>
                      <Link href={`/admin/event/${e.id}`} className="flex flex-col gap-2">
                        <span className="flex flex-wrap items-start justify-between gap-2">
                          <span className="min-w-0">
                            <b className={`block truncate font-semibold ${e.status === "cancelled" ? "line-through" : ""}`}>{e.title}</b>
                            <span className="mt-0.5 block text-[13px] text-on-surface-variant">
                              {placeLabel(e.outlets)} · {fmtEventTime(e.starts_at, e.ends_at)}
                            </span>
                          </span>
                          <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${TONE[e.status] ?? TONE.finished}`}>
                            {EVENT_STATUS_LABEL[e.status] ?? e.status}
                          </span>
                        </span>
                        {e.status === "published" && (
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] font-medium text-on-surface-variant">
                            <span>{used}/{e.seat_quota} kursi terisi</span>
                            <span aria-hidden="true">·</span>
                            <span>{Math.max(0, e.seat_quota - used)} kursi tersisa</span>
                          </span>
                        )}
                      </Link>
                    </SelectableRow>
                  );
                })}
              </ul>
            )}
          </SelectionProvider>
        </section>

        <section id="event-baru" className="card flex min-w-0 flex-col gap-5 p-5 md:p-6" aria-labelledby="baru">
          <div className="flex flex-col gap-1">
            <h2 id="baru" className="section-title">Event baru</h2>
            <p className="text-sm text-on-surface-variant">
              Simpan draf untuk mengirim undangan nanti, atau publikasikan sekarang agar undangan langsung masuk inbox member target.
            </p>
          </div>
          <EventCreateForm action={saveEvent}>
            <EventFields opts={opts} />
          </EventCreateForm>
        </section>
      </div>
    </div>
  );
}
