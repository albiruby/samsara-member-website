"use client";

import { useActionState } from "react";
import { DevFill, type DevFillAccount } from "@/components/dev-fill";
import { login, type LoginState } from "./actions";

export function LoginForm({ dev, next }: { dev?: DevFillAccount[]; next?: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  return (
    <form action={action} className="mt-5 flex flex-col gap-4" noValidate>
      {next && <input type="hidden" name="next" value={next} />}
      {dev && <DevFill accounts={dev} />}
      <label className="flex flex-col gap-1.5">
        <span className="samsara-mono-label font-medium text-pine">Nomor HP</span>
        <input name="phone" className="m-input" type="tel" inputMode="tel" autoComplete="tel" placeholder="08..." defaultValue={state.phone}
          aria-invalid={state.error ? true : undefined} required />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="samsara-mono-label font-medium text-pine">PIN 6 digit</span>
        <input name="pin" className="m-input m-input-pin" placeholder="••••••" type="password" inputMode="numeric"
          autoComplete="current-password" maxLength={6} aria-invalid={state.error ? true : undefined} required />
      </label>
      {state.error && <p role="alert" className="rounded-xl border border-clay/30 bg-white px-3.5 py-3 text-sm font-medium text-clay">{state.error}</p>}
      <button className="samsara-btn-primary w-full py-3.5" disabled={pending}>{pending ? "Memeriksa..." : "Masuk"}</button>
    </form>
  );
}
