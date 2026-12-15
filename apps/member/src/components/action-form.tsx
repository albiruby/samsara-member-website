"use client";

import { startTransition, useActionState, useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { LinkCard } from "@/components/link-card";
import type { ShareLink } from "@/lib/links";

export type FormResult = { error?: string; message?: string; link?: ShareLink; ok?: number };

// Form server action sederhana: isi form + tombol, lalu pesan sukses/gagal
// dan kartu link (bila action mengembalikan link sekali pakai).
export function ActionForm({
  action, children, submit, pendingLabel = "Menyimpan...", confirm, className = "flex flex-col gap-4", variant = "dark",
}: {
  action: (prev: FormResult, form: FormData) => Promise<FormResult>;
  children?: ReactNode; submit: string; pendingLabel?: string; confirm?: string; className?: string;
  variant?: "dark" | "outline";
}) {
  const [state, run, pending] = useActionState<FormResult, FormData>(action, {});
  const form = useRef<HTMLFormElement>(null);

  // React mengosongkan form setelah action selesai, termasuk saat gagal. Karena itu dikirim manual,
  // dan dikosongkan hanya bila berhasil (nilai bawaan terbaru dari server ikut terpakai).
  useEffect(() => { if (!state.error) form.current?.reset(); }, [state]);

  function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (confirm && !window.confirm(confirm)) return;
    const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    startTransition(() => run(data));
  }
  return (
    <div className="flex flex-col gap-3">
      <form ref={form} action={run} onSubmit={send} className={className} noValidate>
        {children}
        <button className={`btn ${variant === "dark" ? "btn-dark" : "btn-outline"} md:!w-auto md:self-start md:px-8`} disabled={pending}>
          {pending ? pendingLabel : submit}
        </button>
      </form>
      {state.error && <p role="alert" className="alert">{state.error}</p>}
      {state.message && <p role="status" className="border-l-2 border-[#2f5a34] bg-white px-4 py-3 text-sm font-semibold">{state.message}</p>}
      {state.link && <LinkCard data={state.link} />}
    </div>
  );
}
