"use client";

import { useActionState } from "react";
import { activateStaff, type SetupState } from "./actions";

export function SetupForm({ token, email, reset = false }: { token: string; email: string; reset?: boolean }) {
  const [state, action, pending] = useActionState<SetupState, FormData>(activateStaff, {});
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="token" value={token} />
      {/* Untuk pengelola password browser */}
      <input type="email" name="username" value={email} autoComplete="username" readOnly hidden />
      <div className="field">
        <span className="label">Email kerja</span>
        <p className="border border-outline-variant bg-surface-low px-4 py-3.5 font-mono text-[15px]">{email}</p>
      </div>
      <label className="field">
        <span className="label">Password baru (min. 12 karakter)</span>
        <input name="password" type="password" className="field-input" autoComplete="new-password" minLength={12}
          aria-invalid={state.error ? true : undefined} autoFocus />
      </label>
      <label className="field">
        <span className="label">Ulangi password</span>
        <input name="password2" type="password" className="field-input" autoComplete="new-password" />
      </label>
      {state.error && <p role="alert" className="alert">{state.error}</p>}
      <button className="btn btn-dark" disabled={pending}>{pending ? "Menyimpan..." : reset ? "Simpan password baru" : "Aktifkan akun"}</button>
    </form>
  );
}
