"use client";

import { useActionState } from "react";
import { DevFill, type DevFillAccount } from "@/components/dev-fill";
import { login, type LoginState } from "./actions";

export function LoginForm({ dev, next }: { dev?: DevFillAccount[]; next?: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      {next && <input type="hidden" name="next" value={next} />}
      {dev && <DevFill accounts={dev} />}
      <label className="field">
        <span className="label">Nomor HP</span>
        <input name="phone" type="tel" className="field-input" autoComplete="tel" inputMode="tel" placeholder="08..." defaultValue={state.phone}
          aria-invalid={state.error ? true : undefined} required />
      </label>
      <label className="field">
        <span className="label">PIN 6 digit</span>
        <input name="pin" type="password" className="field-input field-pin" placeholder="••••••" inputMode="numeric"
          autoComplete="current-password" maxLength={6} aria-invalid={state.error ? true : undefined} required />
      </label>
      {state.error && <p role="alert" className="alert">{state.error}</p>}
      <button className="btn btn-dark mt-1" disabled={pending}>{pending ? "Memeriksa..." : "Masuk"}</button>
    </form>
  );
}
