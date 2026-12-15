"use client";

import { useActionState, useState } from "react";
import { LinkCard } from "@/components/link-card";
import { Icon } from "../admin-icons";
import { createStaff, type TeamState } from "./actions";

type Outlet = { id: string; label: string };

const ROLE_HINT: Record<string, string> = {
  staff: "Kasir/staff outlet. Masuk di perangkat kasir dengan memilih nama + PIN 6 angka. Tidak bisa membuka halaman admin.",
  admin: "Admin outlet: undang member, assign paket, scan, batalkan klaim 15 menit. Login dengan email + password.",
  superadmin: "Akses semua outlet dan pengaturan. Wajib 2FA saat login.",
};

const ROLES: [string, string][] = [["staff", "Staff kasir"], ["admin", "Admin outlet"], ["superadmin", "Superadmin"]];

export function NewStaffForm({ outlets, staffOnly = false }: { outlets: Outlet[]; staffOnly?: boolean }) {
  const [state, action, pending] = useActionState<TeamState, FormData>(createStaff, {});
  const [role, setRole] = useState(state.values?.role || "staff");
  const v = state.values ?? {};
  return (
    <div className="flex flex-col gap-4">
      <form key={state.ok ?? 0} action={action} className="flex flex-col gap-4" noValidate>
        <input type="hidden" name="role" value={role} />
        {!staffOnly && <div role="radiogroup" aria-label="Peran akun" className="grid grid-cols-3 gap-1 rounded-full bg-black/5 p-1">
          {ROLES.map(([v, label]) => (
            <button key={v} type="button" role="radio" aria-checked={role === v} onClick={() => setRole(v)}
              className="min-h-10 rounded-full px-2 text-[14px] font-medium text-on-surface-variant aria-checked:bg-primary aria-checked:text-white">{label}</button>
          ))}
        </div>}
        <p className="flex items-start gap-3 rounded-xl border border-outline-variant bg-surface-container px-4 py-3 text-[14px] leading-snug">
          <Icon name="info" size={18} className="mt-0.5 shrink-0 text-on-surface-variant" />{ROLE_HINT[role]}
        </p>
        <label className="field">
          <span className="text-[15px] font-medium">Nama</span>
          <input name="name" className="field-input" defaultValue={v.name} maxLength={60} placeholder="Nama lengkap" required />
        </label>
        {role !== "superadmin" && !staffOnly && (
          <label className="field">
            <span className="text-[15px] font-medium">Outlet</span>
            <select name="outlet" className="field-input" defaultValue={v.outlet || outlets[0]?.id}>
              {outlets.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          </label>
        )}
        {role !== "staff" && (
          <label className="field">
            <span className="text-[15px] font-medium">Email kerja</span>
            <input name="email" type="email" className="field-input" defaultValue={v.email} autoComplete="off" />
          </label>
        )}
        {role === "admin" && (
          <label className="flex items-start gap-3 text-[15px] leading-snug">
            <input type="checkbox" name="mfa" defaultChecked className="mt-1 size-5 shrink-0" />
            <span>
              Wajib 2FA saat login
              <span className="block text-sm text-on-surface-variant">Sambungkan aplikasi authenticator saat aktivasi. Bisa dimatikan nanti lewat halaman akun.</span>
            </span>
          </label>
        )}
        <label className="field">
          <span className="text-[15px] font-medium">Nomor HP <span className="text-on-surface-variant">(opsional)</span></span>
          <input name="phone" inputMode="tel" className="field-input" defaultValue={v.phone} />
        </label>
        {role !== "superadmin" && (
          <div className="grid grid-cols-2 gap-3">
            <label className="field">
              <span className="text-[15px] font-medium">PIN kasir 6 angka {role === "admin" && <span className="text-on-surface-variant">(opsional)</span>}</span>
              <input name="pin" type="password" inputMode="numeric" maxLength={6} className="field-input field-pin" autoComplete="new-password" />
            </label>
            <label className="field">
              <span className="text-[15px] font-medium">Ulangi PIN</span>
              <input name="pin2" type="password" inputMode="numeric" maxLength={6} className="field-input field-pin" autoComplete="new-password" />
            </label>
          </div>
        )}
        {state.error && <p role="alert" className="alert">{state.error}</p>}
        <button className="btn btn-dark" disabled={pending}>
          {pending ? "Menyimpan..." : <><Icon name="tambah" size={18} />Tambah akun</>}
        </button>
      </form>
      {state.message && <p role="status" className="border-l-2 border-[#2f5a34] bg-white px-4 py-3 text-sm font-semibold">{state.message}</p>}
      {state.link && <LinkCard data={state.link} />}
    </div>
  );
}
