"use client";

import { useActionState, useState, useTransition } from "react";
import { DevFill } from "@/components/dev-fill";
import { beginEnroll, devTotpCode, verifyCode, verifyEnroll, type CodeState, type EnrollState } from "./actions";

function CodeField({ error }: { error?: string }) {
  return (
    <>
      <label className="field">
        <span className="label">Kode 6 digit</span>
        <input name="code" className="field-input field-pin" placeholder="000000" inputMode="numeric" autoComplete="one-time-code"
          maxLength={7} aria-invalid={error ? true : undefined} autoFocus />
      </label>
      {error && <p role="alert" className="alert">{error}</p>}
    </>
  );
}

export function EnrollFlow() {
  const [setup, setSetup] = useState<EnrollState | null>(null);
  const [starting, start] = useTransition();
  const [state, action, pending] = useActionState<CodeState, FormData>(verifyEnroll, {});
  const current = setup;

  if (!current?.factorId) {
    return (
      <div className="flex flex-col gap-4">
        <ol className="lined text-[15px]">
          <li className="py-3"><b className="label mr-2">01</b>Pasang Google Authenticator, Microsoft Authenticator, atau sejenisnya di HP.</li>
          <li className="py-3"><b className="label mr-2">02</b>Scan QR yang muncul berikutnya.</li>
          <li className="py-3"><b className="label mr-2">03</b>Ketik kode 6 digit dari aplikasi itu.</li>
        </ol>
        {setup?.error && <p role="alert" className="alert">{setup.error}</p>}
        <button type="button" className="btn btn-dark" disabled={starting}
          onClick={() => start(async () => setSetup(await beginEnroll()))}>
          {starting ? "Menyiapkan..." : "Tampilkan QR"}
        </button>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="factorId" value={current.factorId} />
      <div className="flex flex-col items-center gap-3 border border-outline-variant bg-white p-5">
        {/* eslint-disable-next-line @next/next/no-img-element -- QR data URI dari Supabase */}
        <img src={current.qr} alt="QR untuk aplikasi authenticator" width={200} height={200} className="size-[200px]" />
        <p className="label text-center">Tidak bisa scan? Ketik kunci ini:</p>
        <code className="break-all text-center font-mono text-sm tracking-wider">{current.secret}</code>
      </div>
      <CodeField error={state.error} />
      <button className="btn btn-dark" disabled={pending}>{pending ? "Memeriksa..." : "Sambungkan"}</button>
    </form>
  );
}

export function ChallengeForm({ dev }: { dev?: boolean }) {
  const [state, action, pending] = useActionState<CodeState, FormData>(verifyCode, {});
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      {dev && <DevFill load={{ label: "Isi kode uji", action: devTotpCode }} />}
      <CodeField error={state.error} />
      <button className="btn btn-dark" disabled={pending}>{pending ? "Memeriksa..." : "Lanjut"}</button>
    </form>
  );
}
