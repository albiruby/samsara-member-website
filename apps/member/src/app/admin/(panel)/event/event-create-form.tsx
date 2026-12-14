"use client";

import { startTransition, useActionState, useState, type FormEvent, type ReactNode } from "react";
import type { FormResult } from "@/components/action-form";

// Form event baru dengan dua pilihan di footer: simpan sebagai draf atau
// langsung publikasikan (undangan masuk inbox member target).
export function EventCreateForm({ action, children }: {
  action: (prev: FormResult, form: FormData) => Promise<FormResult>;
  children: ReactNode;
}) {
  const [state, run, pending] = useActionState<FormResult, FormData>(action, {});
  const [intent, setIntent] = useState<"draft" | "publish" | null>(null);

  function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    setIntent(submitter?.value === "publish" ? "publish" : "draft");
    const data = new FormData(e.currentTarget, submitter);
    startTransition(() => run(data));
  }

  return (
    <div className="flex flex-col gap-3">
      <form action={run} onSubmit={send} className="flex flex-col gap-4" noValidate>
        {children}
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" name="intent" value="draft" disabled={pending}
            className="btn btn-outline md:!w-auto md:px-6">
            Simpan draf
          </button>
          <button type="submit" name="intent" value="publish" disabled={pending}
            className="btn btn-dark md:!w-auto md:px-8">
            {pending && intent === "publish" ? "Mempublikasikan..." : "Publikasikan"}
          </button>
        </div>
      </form>
      {state.error && <p role="alert" className="alert">{state.error}</p>}
      {state.message && <p role="status" className="border-l-2 border-[#2f5a34] bg-white px-4 py-3 text-sm font-semibold">{state.message}</p>}
    </div>
  );
}
