"use client";

import { useActionState, useState } from "react";
import { cancelUsage, type CancelState } from "./actions";

export function CancelUsageForm({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<CancelState, FormData>(cancelUsage, {});
  if (!open) return <button type="button" className="text-link !min-h-9" onClick={() => setOpen(true)}>Batalkan</button>;
  return (
    <form action={action} className="col-span-full flex flex-col gap-3 border border-outline-variant bg-white p-4" noValidate>
      <input type="hidden" name="id" value={id} />
      <label className="field">
        <span className="label">Alasan pembatalan</span>
        <input name="reason" className="field-input" maxLength={200} autoFocus placeholder="Salah pilih menu" />
      </label>
      <p className="text-sm text-on-surface-variant">Kuota kembali ke member. Catatan tetap tersimpan dengan tanda batal.</p>
      {state.error && <p role="alert" className="alert">{state.error}</p>}
      <div className="flex gap-2">
        <button className="btn btn-dark !w-auto px-6" disabled={pending}>{pending ? "..." : "Batalkan klaim"}</button>
        <button type="button" className="btn btn-outline !w-auto px-6" onClick={() => setOpen(false)}>Kembali</button>
      </div>
    </form>
  );
}
