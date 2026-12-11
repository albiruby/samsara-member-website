"use client";

import { useActionState, useState } from "react";
import { verifyPayment, type VerifyState } from "./actions";

export function VerifyForm({ paymentId }: { paymentId: string }) {
  const [state, action, pending] = useActionState<VerifyState, FormData>(verifyPayment, {});
  const [rejecting, setRejecting] = useState(false);
  return (
    <form action={action} className="flex flex-col gap-3" noValidate>
      <input type="hidden" name="paymentId" value={paymentId} />
      {rejecting && (
        <label className="field">
          <span className="label">Alasan penolakan</span>
          <input name="reason" className="field-input" maxLength={200} autoFocus placeholder="Nominal di bukti tidak sesuai" />
        </label>
      )}
      {state.error && <p role="alert" className="alert">{state.error}</p>}
      <div className="flex flex-wrap gap-2">
        {rejecting ? (
          <>
            <button name="decision" value="reject" className="btn btn-dark !w-auto px-6" disabled={pending}>Tolak pembayaran</button>
            <button type="button" className="btn btn-outline !w-auto px-6" onClick={() => setRejecting(false)}>Kembali</button>
          </>
        ) : (
          <>
            <button name="decision" value="verify" className="btn btn-dark !w-auto px-6" disabled={pending}>{pending ? "..." : "Verifikasi"}</button>
            <button type="button" className="btn btn-outline !w-auto px-6" onClick={() => setRejecting(true)}>Tolak</button>
          </>
        )}
      </div>
    </form>
  );
}
