"use client";

import { useActionState, useState } from "react";
import type { FormResult } from "@/components/action-form";
import { saveProfile } from "./actions";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const norm = (v: string) => v.trim().toLowerCase();

// Tanggal lahir dan email. Tombol simpan baru aktif saat ada perubahan yang valid.
export function ProfileForm({ birth, email, today }: { birth: string; email: string; today: string }) {
  const [state, run, pending] = useActionState<FormResult, FormData>(saveProfile, {});
  const [b, setB] = useState(birth);
  const [e, setE] = useState(email);
  const [touched, setTouched] = useState(false);

  const emailBad = e.trim() !== "" && !EMAIL.test(e.trim());
  const dirty = b !== birth || norm(e) !== norm(email);

  return (
    <form action={run} noValidate className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-2">
        <label className="field">
          <span className="label">Tanggal lahir</span>
          <input name="birth" type="date" min="1900-01-01" max={today} autoComplete="bday" className="field-input" value={b} onChange={(ev) => setB(ev.target.value)} />
          <span className="text-sm text-on-surface-variant">Dipakai untuk paket ulang tahun. Tidak ditampilkan ke member lain.</span>
        </label>
        <label className="field">
          <span className="label">Email <span className="normal-case tracking-normal">(opsional)</span></span>
          <input name="email" type="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="email"
            placeholder="nama@email.com" className="field-input" value={e}
            aria-invalid={touched && emailBad} aria-describedby={touched && emailBad ? "email-err" : undefined}
            onChange={(ev) => setE(ev.target.value)} onBlur={() => setTouched(true)} />
          {touched && emailBad && <span id="email-err" role="alert" className="text-sm text-error">Format email belum benar, contoh: nama@email.com</span>}
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <button className="btn btn-dark md:!w-auto md:px-8" disabled={pending || !dirty || emailBad}>{pending ? "Menyimpan..." : "Simpan perubahan"}</button>
        {!dirty && !state.message && <span className="text-sm text-on-surface-variant">Belum ada perubahan.</span>}
        {state.message && !dirty && <span role="status" className="text-sm font-semibold text-[#2f5a34]">✓ {state.message}</span>}
      </div>
      {state.error && <p role="alert" className="alert">{state.error}</p>}
    </form>
  );
}
