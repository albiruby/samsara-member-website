"use client";

import { useState, useTransition } from "react";
import type { CheckinDone, CheckinFound, CheckinLookup, TodayEvent } from "@/lib/checkin";
import { Camera } from "../scan/camera";
import { ManualForms, Verdict } from "../scan/scanner";

export type CheckinApi = {
  lookup: (eventId: string, input: { qr?: string; phone?: string; code?: string }) => Promise<CheckinLookup>;
  confirm: (session: string, guests: number) => Promise<CheckinDone>;
};

const RSVP_LABEL: Record<string, string> = {
  going: "Konfirmasi hadir", waitlisted: "Masih di daftar tunggu", not_going: "Sebelumnya menolak",
};

const clock = (iso: string) =>
  new Intl.DateTimeFormat("id-ID", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(new Date(iso));

type Screen = { kind: "scan"; error?: string } | { kind: "found"; found: CheckinFound } | { kind: "done"; done: CheckinDone };

export function CheckIn({ events, api }: { events: TodayEvent[]; api: CheckinApi }) {
  const [eventId, setEventId] = useState(events[0]?.id ?? "");
  const [screen, setScreen] = useState<Screen>({ kind: "scan" });
  const [guests, setGuests] = useState(0);
  const [busy, start] = useTransition();
  const event = events.find((e) => e.id === eventId);

  if (!event) {
    return (
      <div className="flex max-w-xl flex-col gap-3">
        <h1 className="page-title">Check-in event</h1>
        <p className="lead">Tidak ada event yang check-in-nya terbuka sekarang. Check-in dibuka 3 jam sebelum acara sampai 2 jam setelah selesai.</p>
      </div>
    );
  }

  const lookup = (input: { qr?: string; phone?: string; code?: string }) => start(async () => {
    const r = await api.lookup(event.id, input).catch(() => ({ error: "Koneksi terputus. Coba lagi." }));
    if ("found" in r) { setGuests(r.found.rsvp === "going" ? r.found.guests : 0); setScreen({ kind: "found", found: r.found }); }
    else setScreen({ kind: "scan", error: r.error });
  });
  const reset = () => setScreen({ kind: "scan" });

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <p className="label label-accent">{event.outlet} · mulai {clock(event.startsAt)}</p>
        <h1 className="page-title">{event.title}</h1>
        <p className="label">Sudah datang {event.arrived} dari {event.quota} kursi</p>
        {events.length > 1 && (
          <label className="field max-w-md">
            <span className="label">Ganti event</span>
            <select className="field-input" value={eventId} onChange={(e) => { setEventId(e.target.value); reset(); }}>
              {events.map((e) => <option key={e.id} value={e.id}>{e.title} · {clock(e.startsAt)}</option>)}
            </select>
          </label>
        )}
      </header>

      {screen.kind === "done" && (
        <Verdict ok={screen.done.ok}
          title={screen.done.ok ? screen.done.name : "Check-in ditolak"}
          sub={screen.done.ok ? (screen.done.kind === "rsvp" ? "Hadir sesuai RSVP" : "Walk-in (tanpa RSVP)") : undefined}
          detail={screen.done.ok ? (screen.done.guests ? `Bersama ${screen.done.guests} tamu.` : "Datang sendiri.") : screen.done.error}>
          <button type="button" className="btn btn-dark" onClick={reset}>Scan berikutnya</button>
        </Verdict>
      )}

      {screen.kind === "found" && (
        <section className="flex max-w-xl flex-col gap-5 border border-outline-variant bg-white p-6">
          <div>
            <p className="label">HP ••{screen.found.phoneTail}</p>
            <p className="text-[26px] font-extrabold uppercase leading-tight">{screen.found.name}</p>
            <p className={`label mt-1 ${screen.found.rsvp === "going" ? "text-[#2f5a34]" : "label-accent"}`}>
              {screen.found.rsvp ? RSVP_LABEL[screen.found.rsvp] : "Tidak RSVP: masuk sebagai walk-in"}
              {screen.found.rsvp === "going" && screen.found.guests ? ` · ${screen.found.guests} tamu` : ""}
            </p>
          </div>
          {screen.found.already ? (
            <p role="alert" className="alert">Sudah check-in pukul {screen.found.already}.</p>
          ) : (
            <>
              {screen.found.maxGuests > 0 && (
                <div className="flex items-center gap-4">
                  <span className="label">Tamu yang datang</span>
                  <div className="flex items-center gap-2">
                    <button type="button" className="size-12 border border-outline-variant text-xl" aria-label="Kurangi tamu"
                      onClick={() => setGuests((g) => Math.max(0, g - 1))}>−</button>
                    <span className="w-8 text-center text-xl font-bold" aria-live="polite">{guests}</span>
                    <button type="button" className="size-12 border border-outline-variant text-xl" aria-label="Tambah tamu"
                      onClick={() => setGuests((g) => Math.min(screen.found.maxGuests, g + 1))}>+</button>
                  </div>
                </div>
              )}
              <button type="button" className="btn btn-dark" disabled={busy}
                onClick={() => start(async () => {
                  const done = await api.confirm(screen.found.session, guests).catch(() => ({ ok: false as const, error: "Koneksi terputus. Coba lagi." }));
                  setScreen({ kind: "done", done });
                })}>
                {busy ? "Mencatat..." : "Check-in"}
              </button>
            </>
          )}
          <button type="button" className="text-link self-start" onClick={reset}>Batal</button>
        </section>
      )}

      {screen.kind === "scan" && (
        <div className="grid gap-6 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] md:gap-10">
          <div className="flex flex-col gap-3">
            <Camera active={!busy} onRead={(qr) => lookup({ qr })} />
            <p className="label" aria-live="polite">{busy ? "Memeriksa QR..." : "Arahkan kamera ke QR member"}</p>
            {screen.error && <p role="alert" className="text-sm text-error">{screen.error}</p>}
          </div>
          <ManualForms busy={busy} onPayload={(qr) => lookup({ qr })} onCode={(phone, code) => lookup({ phone, code })} />
        </div>
      )}
    </div>
  );
}
