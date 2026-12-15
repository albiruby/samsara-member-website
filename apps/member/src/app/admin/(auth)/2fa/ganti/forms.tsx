"use client";

import { useActionState } from "react";
import { OtpInput } from "@/components/otp-input";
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
      <div className="field">
        <span className="label" aria-hidden="true">Kode 6 digit dari HP baru</span>
        <OtpInput label="Kode 6 digit dari HP baru" invalid={!!state.error} autoFocus />
      </div>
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
