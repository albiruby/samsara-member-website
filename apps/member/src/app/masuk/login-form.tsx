"use client";

import { useActionState, useState } from "react";
import { DevFill, type DevFillAccount } from "@/components/dev-fill";
import { login, type LoginState } from "./actions";

export function LoginForm({ dev, next }: { dev?: DevFillAccount[]; next?: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  const [showPin, setShowPin] = useState(false);
  return (
    <form action={action} className="flex flex-col gap-6" noValidate>
      {next && <input type="hidden" name="next" value={next} />}
      {dev && <DevFill accounts={dev} />}
      <label className="field">
        <span className="label">Nomor HP</span>
        <input name="phone" type="tel" className="field-input" autoComplete="tel" inputMode="tel" placeholder="08..." defaultValue={state.phone}
          aria-invalid={state.error ? true : undefined} required />
      </label>
      <div className="field">
        <label htmlFor="pin" className="label">PIN 6 digit</label>
        <div className="glass-secret">
          <input id="pin" name="pin" type={showPin ? "text" : "password"} className="field-input field-pin" placeholder="••••••" inputMode="numeric"
            autoComplete="current-password" maxLength={6} aria-invalid={state.error ? true : undefined} required />
          <button type="button" className="glass-eye" onClick={() => setShowPin((v) => !v)}
            aria-label={showPin ? "Sembunyikan PIN" : "Tampilkan PIN"} aria-pressed={showPin}>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
              <circle cx="12" cy="12" r="2.8" />
              {showPin && <path d="M4 4l16 16" />}
            </svg>
          </button>
        </div>
      </div>
      <details className="glass-forgot">
        <summary>Lupa PIN?</summary>
        <p>Minta link reset PIN ke admin outlet tempat kamu diundang. Link berlaku 24 jam dan hanya bisa dipakai sekali.</p>
      </details>
      {state.error && <p role="alert" className="alert">{state.error}</p>}
      <button className="btn btn-dark" disabled={pending}>{pending ? "Memeriksa..." : "Masuk"}</button>
    </form>
  );
}
