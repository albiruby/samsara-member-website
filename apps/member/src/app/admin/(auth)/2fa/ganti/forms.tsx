"use client";

import { useActionState } from "react";
import { cancelRotation, finishRotation, startRotation, type CodeState, type EnrollState } from "../actions";

export function StartRotation() {
  const [state, action, pending] = useActionState<EnrollState, FormData>(startRotation, {});
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <label className="field">
        <span className="label">Password akun ini</span>
        <input name="password" type="password" className="field-input" autoComplete="current-password" autoFocus />
      </label>
      {state.error && <p role="alert" className="alert">{state.error}</p>}
      <button className="btn btn-dark" disabled={pending}>{pending ? "Memeriksa..." : "Lanjut"}</button>
    </form>
  );
}

export function FinishRotation() {
  const [state, action, pending] = useActionState<CodeState, FormData>(finishRotation, {});
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <label className="field">
        <span className="label">Kode 6 digit dari HP baru</span>
        <input name="code" className="field-input field-pin" placeholder="000000" inputMode="numeric"
          autoComplete="one-time-code" maxLength={7} aria-invalid={state.error ? true : undefined} autoFocus />
      </label>
      {state.error && <p role="alert" className="alert">{state.error}</p>}
      <button className="btn btn-dark" disabled={pending}>{pending ? "Memeriksa..." : "Pakai authenticator baru"}</button>
    </form>
  );
}

export function CancelRotation() {
  return (
    <form action={cancelRotation}>
      <button className="text-link">Batalkan dan hapus QR ini</button>
    </form>
  );
}
