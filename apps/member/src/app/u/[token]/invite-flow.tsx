"use client";

import Link from "next/link";
import { useActionState } from "react";
import { activate, checkPhone, type InviteState } from "./actions";

export function InviteFlow({ token, reset = false }: { token: string; reset?: boolean }) {
  const [phoneState, phoneAction, phonePending] = useActionState<InviteState, FormData>(checkPhone, { step: "phone" });
  const [pinState, pinAction, pinPending] = useActionState<InviteState, FormData>(activate, { step: "pin" });

  if (phoneState.step === "phone" || (pinState.step === "phone" && pinState.error)) {
    const error = pinState.step === "phone" ? pinState.error : phoneState.error;
    return (
      <form action={phoneAction} className="flex flex-col gap-5" noValidate>
        <p className="label">Langkah 1 dari 2</p>
        <input type="hidden" name="token" value={token} />
        <label className="field">
          <span className="label">{reset ? "Nomor HP akun kamu" : "Nomor HP yang didaftarkan admin"}</span>
          <input name="phone" className="field-input" inputMode="tel" autoComplete="tel" placeholder="08..." defaultValue={phoneState.typed}
            aria-invalid={error ? true : undefined} autoFocus />
        </label>
        {error && <p role="alert" className="alert">{error}</p>}
        <button className="btn btn-dark" disabled={phonePending}>{phonePending ? "Memeriksa..." : "Lanjut"}</button>
      </form>
    );
  }

  return (
    <form action={pinAction} className="flex flex-col gap-5" noValidate>
      <div className="flex flex-col gap-2">
        <p className="label">Langkah 2 dari 2</p>
        <h2 className="section-title">{reset ? "PIN baru" : "Lengkapi profil dan buat PIN"}</h2>
        <p className="lead text-[15px]">PIN 6 digit dipakai setiap kali kamu masuk dengan nomor HP.</p>
      </div>
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="phone" value={phoneState.phone} />
      {!reset && (
        <>
          <label className="field">
            <span className="label">Nama lengkap</span>
            <input key={pinState.name ?? phoneState.name} name="name" className="field-input" autoComplete="name" maxLength={80}
              defaultValue={pinState.name ?? phoneState.name} />
          </label>
          <label className="field">
            <span className="label">Tanggal lahir</span>
            <input key={pinState.birth} name="birth" type="date" min="1900-01-01" autoComplete="bday" className="field-input" defaultValue={pinState.birth} />
          </label>
        </>
      )}
      <label className="field">
        <span className="label">PIN baru</span>
        <input name="pin" className="field-input field-pin" placeholder="••••••" type="password" inputMode="numeric"
          autoComplete="new-password" maxLength={6} autoFocus={reset} />
      </label>
      <label className="field">
        <span className="label">Ulangi PIN</span>
        <input name="pin2" className="field-input field-pin" placeholder="••••••" type="password" inputMode="numeric"
          autoComplete="new-password" maxLength={6} />
      </label>
      <p className="text-sm text-on-surface-variant">Hindari tanggal lahir, 123456, atau angka yang sama semua.</p>
      {!reset && (
        <label className="flex items-start gap-3 border-y border-outline-variant py-4 text-sm">
          <input type="checkbox" name="consent" className="mt-0.5 size-5 shrink-0 accent-[var(--primary)]" />
          <span>
            Saya setuju data saya diproses Samsara Group sesuai{" "}
            <Link href="/privasi" target="_blank" className="underline underline-offset-2">Kebijakan Privasi</Link> dan UU PDP.
          </span>
        </label>
      )}
      {pinState.error && <p role="alert" className="alert">{pinState.error}</p>}
      <button className="btn btn-dark" disabled={pinPending}>{pinPending ? "Menyimpan..." : reset ? "Simpan PIN baru" : "Simpan PIN"}</button>
    </form>
  );
}
