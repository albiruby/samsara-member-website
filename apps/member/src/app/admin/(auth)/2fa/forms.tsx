"use client";

import Link from "next/link";
import { useActionState } from "react";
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

export function BeginEnroll() {
  const [state, action, pending] = useActionState<EnrollState, FormData>(beginEnroll, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <ol className="lined text-[15px]">
        <li className="py-3"><b className="label mr-2">01</b>Pasang Google Authenticator, Microsoft Authenticator, atau sejenisnya di HP.</li>
        <li className="py-3"><b className="label mr-2">02</b>Scan QR yang muncul berikutnya.</li>
        <li className="py-3"><b className="label mr-2">03</b>Ketik kode 6 digit dari aplikasi itu.</li>
      </ol>
      {state.error && <p role="alert" className="alert">{state.error}</p>}
      <button className="btn btn-dark" disabled={pending}>{pending ? "Menyiapkan..." : "Tampilkan QR"}</button>
    </form>
  );
}

export function EnrollVerify({ qr, secret }: { qr: string; secret: string }) {
  const [state, action, pending] = useActionState<CodeState, FormData>(verifyEnroll, {});
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <div className="flex flex-col items-center gap-3 border border-outline-variant bg-white p-5">
        {/* eslint-disable-next-line @next/next/no-img-element -- QR data URI dibuat di server */}
        <img src={qr} alt="QR untuk aplikasi authenticator" width={200} height={200} className="size-[200px]" />
        <p className="label text-center">Tidak bisa scan? Ketik kunci ini:</p>
        <code className="break-all text-center font-mono text-sm tracking-wider">{secret}</code>
      </div>
      <p className="text-sm text-on-surface-variant">
        QR ini tetap sama selama halaman tidak ditutup. Setelah kode terverifikasi, kamu mendapat 10 kode pemulihan untuk keadaan darurat.
      </p>
      <CodeField error={state.error} />
      <button className="btn btn-dark" disabled={pending}>{pending ? "Memeriksa..." : "Sambungkan"}</button>
      <Link href="/admin/2fa" className="text-link self-center">Muat ulang QR</Link>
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
