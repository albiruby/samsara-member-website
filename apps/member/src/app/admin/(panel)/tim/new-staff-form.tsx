"use client";

import { useActionState, useState } from "react";
import { LinkCard } from "@/components/link-card";
import { createStaff, type TeamState } from "./actions";

type Outlet = { id: string; label: string };

const ROLE_HINT: Record<string, string> = {
  staff: "Kasir/staff outlet. Masuk di perangkat kasir dengan memilih nama + PIN 6 angka. Tidak bisa membuka halaman admin.",
  admin: "Admin outlet: undang member, assign paket, scan, batalkan klaim 15 menit. Login dengan email + password.",
  superadmin: "Akses semua outlet dan pengaturan. Wajib 2FA saat login.",
};

export function NewStaffForm({ outlets }: { outlets: Outlet[] }) {
  const [state, action, pending] = useActionState<TeamState, FormData>(createStaff, {});
  const [role, setRole] = useState(state.values?.role || "staff");
  const v = state.values ?? {};
  return (
    <div className="flex flex-col gap-4">
      <form key={state.ok ?? 0} action={action} className="grid gap-4 md:grid-cols-2" noValidate>
        <label className="field">
          <span className="label">Nama</span>
          <input name="name" className="field-input" defaultValue={v.name} maxLength={60} required />
        </label>
        <label className="field">
          <span className="label">Peran</span>
          <select name="role" className="field-input" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="staff">Staff kasir</option>
            <option value="admin">Admin outlet</option>
            <option value="superadmin">Superadmin</option>
          </select>
        </label>
        <p className="text-sm text-on-surface-variant md:col-span-2">{ROLE_HINT[role]}</p>
        {role !== "superadmin" && (
          <label className="field">
            <span className="label">Outlet</span>
            <select name="outlet" className="field-input" defaultValue={v.outlet || outlets[0]?.id}>
              {outlets.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          </label>
        )}
        {role !== "staff" && (
          <label className="field">
            <span className="label">Email kerja</span>
            <input name="email" type="email" className="field-input" defaultValue={v.email} autoComplete="off" />
          </label>
        )}
        <label className="field">
          <span className="label">Nomor HP <span className="normal-case tracking-normal">(opsional)</span></span>
          <input name="phone" inputMode="tel" className="field-input" defaultValue={v.phone} />
        </label>
        {role !== "superadmin" && (
          <>
            <label className="field">
              <span className="label">PIN kasir 6 angka {role === "admin" && <span className="normal-case tracking-normal">(opsional)</span>}</span>
              <input name="pin" type="password" inputMode="numeric" maxLength={6} className="field-input field-pin" autoComplete="new-password" />
            </label>
            <label className="field">
              <span className="label">Ulangi PIN</span>
              <input name="pin2" type="password" inputMode="numeric" maxLength={6} className="field-input field-pin" autoComplete="new-password" />
            </label>
          </>
        )}
        {state.error && <p role="alert" className="alert md:col-span-2">{state.error}</p>}
        <button className="btn btn-dark md:col-span-2 md:!w-auto md:justify-self-start md:px-8" disabled={pending}>
          {pending ? "Menyimpan..." : "Tambah akun"}
        </button>
      </form>
      {state.message && <p role="status" className="border-l-2 border-[#2f5a34] bg-white px-4 py-3 text-sm font-semibold">{state.message}</p>}
      {state.link && <LinkCard data={state.link} />}
    </div>
  );
}
