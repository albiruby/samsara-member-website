"use client";

import { useActionState } from "react";
import { recoverMfa, type CodeState } from "../actions";

export function RecoverForm() {
  const [state, action, pending] = useActionState<CodeState, FormData>(recoverMfa, {});
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <label className="field">
        <span className="label">Password akun</span>
        <input name="password" type="password" className="field-input" autoComplete="current-password" autoFocus />
      </label>
      <label className="field">
        <span className="label">Satu kode pemulihan</span>
        <input name="recovery" className="field-input font-mono tracking-wider" placeholder="ABCD-EFGH"
          autoComplete="one-time-code" maxLength={12} />
      </label>
      {state.error && <p role="alert" className="alert">{state.error}</p>}
      <button className="btn btn-dark" disabled={pending}>{pending ? "Memeriksa..." : "Pulihkan akun"}</button>
      <p className="text-sm text-on-surface-variant">
        Setelah berhasil, semua perangkat yang masih login akan keluar dan kode pemulihan yang dipakai tidak berlaku lagi.
      </p>
    </form>
  );
}
