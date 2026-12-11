"use client";

import { useActionState } from "react";
import { InviteCard } from "../../invite-card";
import { reissueInvite, type InviteFormState } from "../actions";

export function Reissue({ memberId, pending: hasOpen }: { memberId: string; pending: boolean }) {
  const [state, action, pending] = useActionState<InviteFormState, FormData>(reissueInvite, {});
  if (state.invite) return <InviteCard invite={state.invite} />;
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="memberId" value={memberId} />
      <p className="text-[15px] text-on-surface-variant">
        {hasOpen
          ? "Link undangan lama tidak bisa ditampilkan lagi karena hanya hash-nya yang disimpan. Buat undangan baru; link lama otomatis tidak berlaku."
          : "Undangan sebelumnya sudah lewat. Buat undangan baru yang berlaku 7 hari."}
      </p>
      {state.error && <p role="alert" className="alert">{state.error}</p>}
      <button className="btn btn-dark md:w-auto md:self-start md:px-8" disabled={pending}>
        {pending ? "Membuat undangan..." : "Buat undangan baru"}
      </button>
    </form>
  );
}
