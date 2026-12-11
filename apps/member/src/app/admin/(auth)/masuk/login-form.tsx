"use client";

import { useActionState } from "react";
import { DevFill, type DevFillAccount } from "@/components/dev-fill";
import { staffLogin, type StaffLoginState } from "./actions";

export function StaffLoginForm({ dev }: { dev?: DevFillAccount[] }) {
  const [state, action, pending] = useActionState<StaffLoginState, FormData>(staffLogin, {});
  const invalid = state.error ? true : undefined;
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      {dev && <DevFill accounts={dev} />}
      <label className="field">
        <span className="label">Email kerja</span>
        <input name="email" type="email" className="field-input" autoComplete="username" inputMode="email"
          defaultValue={state.email} aria-invalid={invalid} required />
      </label>
      <label className="field">
        <span className="label">Password</span>
        <input name="password" type="password" className="field-input" autoComplete="current-password"
          aria-invalid={invalid} required />
      </label>
      {state.error && <p role="alert" className="alert">{state.error}</p>}
      <button className="btn btn-dark mt-1" disabled={pending}>{pending ? "Memeriksa..." : "Masuk"}</button>
    </form>
  );
}
