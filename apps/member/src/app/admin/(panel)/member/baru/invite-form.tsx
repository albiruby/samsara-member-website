"use client";

import Link from "next/link";
import { useActionState } from "react";
import { outletLabel } from "@/lib/outlet-match";
import { InviteCard } from "../../invite-card";
import { inviteMember, type InviteFormState } from "../actions";

type Outlet = { id: string; name: string; city: string | null; status: string };

export function InviteForm({ outlets, fixedOutlet, canChoose }: {
  outlets: Outlet[]; fixedOutlet: Outlet | null; canChoose: boolean;
}) {
  const [state, action, pending] = useActionState<InviteFormState, FormData>(inviteMember, {});

  if (state.invite) {
    return (
      <div className="flex flex-col gap-6">
        <InviteCard invite={state.invite} />
        <div className="flex flex-col gap-3 md:flex-row">
          {/* Muat ulang supaya form kosong lagi dan link lama hilang dari layar */}
          <button type="button" className="btn btn-dark md:w-auto" onClick={() => window.location.reload()}>Undang member lain</button>
          <Link href="/admin/member" className="btn btn-outline md:w-auto">Lihat daftar member</Link>
        </div>
      </div>
    );
  }

  const v = state.values;
  return (
    // key: form dibuat ulang dengan isian terakhir, karena React mengosongkan <select> saat reset.
    <form key={JSON.stringify(v ?? {})} action={action} className="grid gap-5 md:grid-cols-2 md:gap-x-6" noValidate>
      <label className="field md:col-span-2">
        <span className="label">Nama lengkap</span>
        <input name="name" className="field-input" autoComplete="off" defaultValue={v?.name} maxLength={80} required />
      </label>
      <label className="field">
        <span className="label">Nomor HP member</span>
        <input name="phone" className="field-input" inputMode="tel" autoComplete="off" placeholder="08..." defaultValue={v?.phone} required />
      </label>
      {fixedOutlet ? (
        <div className="field">
          <span className="label">Outlet</span>
          <p className="flex min-h-[52px] items-center border border-outline-variant bg-surface-low px-4">{outletLabel(fixedOutlet)}</p>
        </div>
      ) : canChoose ? (
        <label className="field">
          <span className="label">Outlet yang mengundang</span>
          <input name="outlet" list="outlet-options" className="field-input" autoComplete="off"
            defaultValue={v?.outlet} maxLength={80} placeholder="Ketik atau pilih, mis. Outpace · Bogor" required />
          <datalist id="outlet-options">
            {outlets.map((o) => <option key={o.id} value={outletLabel(o)}>{o.status === "coming_soon" ? "Segera buka" : undefined}</option>)}
          </datalist>
          <span className="text-xs text-on-surface-variant">Bisa diketik bebas. Pilih dari saran supaya tidak salah outlet; outlet “Segera buka” juga tersedia.</span>
        </label>
      ) : (
        <div className="field">
          <span className="label">Outlet</span>
          <p role="alert" className="flex min-h-[52px] items-center border border-error bg-white px-4 text-error">Outlet akun Anda nonaktif. Hubungi superadmin.</p>
        </div>
      )}
      <p className="text-sm text-on-surface-variant md:col-span-2">
        Member membuka link, mengetik nomor HP yang sama, lalu membuat PIN. Paket di-assign terpisah setelahnya.
      </p>
      {state.error && <p role="alert" className="alert md:col-span-2">{state.error}</p>}
      <button className="btn btn-dark md:col-span-2 md:w-auto md:justify-self-start md:px-10" disabled={pending || (!fixedOutlet && !canChoose)}>
        {pending ? "Membuat undangan..." : "Buat undangan"}
      </button>
    </form>
  );
}
