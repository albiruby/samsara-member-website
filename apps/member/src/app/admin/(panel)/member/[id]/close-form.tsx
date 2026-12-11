"use client";

import { useActionState, useState } from "react";
import { closeAssignment, type CloseState } from "./paket/actions";

// Superadmin: akhiri paket aktif / batalkan paket terjadwal, dengan alasan.
export function CloseForm({ assignmentId, scheduled }: { assignmentId: string; scheduled: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<CloseState, FormData>(closeAssignment, {});
  const verb = scheduled ? "Batalkan" : "Akhiri";
  if (!open) return <button type="button" className="text-link !min-h-9" onClick={() => setOpen(true)}>{verb}</button>;
  return (
    <form action={action} className="col-span-full flex flex-col gap-3 border border-outline-variant bg-white p-4" noValidate>
      <input type="hidden" name="assignmentId" value={assignmentId} />
      <label className="field">
        <span className="label">Alasan {verb.toLowerCase()} paket</span>
        <input name="reason" className="field-input" maxLength={200} autoFocus placeholder={scheduled ? "Member batal perpanjang" : "Salah assign paket"} />
      </label>
      <p className="text-sm text-on-surface-variant">
        {scheduled ? "Paket terjadwal tidak akan aktif." : "Paket berhenti hari ini dan tidak bisa dipakai lagi."} Tercatat di audit log.
      </p>
      {state.error && <p role="alert" className="alert">{state.error}</p>}
      <div className="flex gap-2">
        <button className="btn btn-dark !w-auto px-6" disabled={pending}>{pending ? "..." : verb}</button>
        <button type="button" className="btn btn-outline !w-auto px-6" onClick={() => setOpen(false)}>Kembali</button>
      </div>
    </form>
  );
}
