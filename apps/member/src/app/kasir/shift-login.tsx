"use client";

import { useActionState, useState } from "react";
import { startShift, type ShiftState } from "./actions";

type Person = { id: string; name: string; role: string; hasPin: boolean };

// Layar terkunci: pilih nama lalu ketik PIN 6 angka dengan tombol besar.
export function ShiftLogin({ people }: { people: Person[] }) {
  const [state, action, pending] = useActionState<ShiftState, FormData>(startShift, {});
  const [who, setWho] = useState<Person | null>(null);
  const [pin, setPin] = useState("");

  if (!who) {
    return (
      <div className="flex flex-col gap-4">
        <h2 className="section-title">Siapa yang bertugas?</h2>
        {people.length === 0 && <p className="lead">Belum ada akun tim dengan PIN kasir di outlet ini. Minta admin outlet atau superadmin mengaturnya di menu Tim.</p>}
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {people.map((p) => (
            <li key={p.id}>
              <button type="button" disabled={!p.hasPin} onClick={() => { setWho(p); setPin(""); }}
                className="flex min-h-20 w-full flex-col items-start justify-center border border-outline-variant bg-white px-5 text-left hover:border-primary disabled:opacity-50">
                <span className="text-lg font-bold uppercase">{p.name}</span>
                <span className="label">{p.hasPin ? p.role : "Belum punya PIN"}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const press = (d: string) => setPin((v) => (v.length < 6 ? v + d : v));
  return (
    <form action={(fd) => { setPin(""); action(fd); }} className="mx-auto flex w-full max-w-sm flex-col gap-5">
      <input type="hidden" name="staff" value={who.id} />
      <input type="hidden" name="pin" value={pin} />
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="section-title">{who.name}</h2>
        <button type="button" className="text-link" onClick={() => setWho(null)}>Ganti nama</button>
      </div>
      <p aria-live="polite" className="flex justify-center gap-3" aria-label={`${pin.length} dari 6 angka`}>
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className={`size-4 rounded-full border-2 border-primary ${i < pin.length ? "bg-primary" : ""}`} />
        ))}
      </p>
      {state.error && <p role="alert" className="alert">{state.error}</p>}
      <div className="grid grid-cols-3 gap-3">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <button key={d} type="button" onClick={() => press(d)} className="h-16 border border-outline-variant bg-white text-2xl font-bold">{d}</button>
        ))}
        <button type="button" onClick={() => setPin("")} className="h-16 border border-outline-variant bg-white text-sm font-semibold">Hapus</button>
        <button type="button" onClick={() => press("0")} className="h-16 border border-outline-variant bg-white text-2xl font-bold">0</button>
        <button type="button" onClick={() => setPin((v) => v.slice(0, -1))} className="h-16 border border-outline-variant bg-white text-sm font-semibold" aria-label="Hapus satu angka">←</button>
      </div>
      <button className="btn btn-dark" disabled={pin.length !== 6 || pending}>{pending ? "Memeriksa..." : "Mulai shift"}</button>
    </form>
  );
}
