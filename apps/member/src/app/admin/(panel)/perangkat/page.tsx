import { ExportLink } from "@/components/export-link";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { SelectableRow, SelectionProvider, SelectionToolbar } from "@/components/selection";
import { currentDevice, IDLE_MINUTES, shiftCutoff } from "@/lib/device";
import { manageableOutlets, outletLabel } from "@/lib/outlets";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { deleteDevices, endDeviceShift, forgetThisDevice, registerDevice, revokeDevice } from "./actions";

export const metadata: Metadata = { title: "Perangkat kasir · Admin Samsara", robots: { index: false } };
export const instant = false;

type Row = {
  id: string; label: string; outlet_id: string; registered_at: string; last_seen_at: string | null;
  device_shifts: { started_at: string; ended_at: string | null; staff_accounts: { name: string } }[];
};

const fmt = (iso: string) =>
  new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(new Date(iso));

export default async function PerangkatPage() {
  const staff = await requireStaff(["superadmin"]);
  const outlets = (await manageableOutlets(staff)).filter((o) => o.status === "active");
  const here = await currentDevice();
  const { data } = await adminClient().from("outlet_devices")
    .select("id, label, outlet_id, registered_at, last_seen_at, device_shifts(started_at, ended_at, staff_accounts(name))")
    .in("outlet_id", outlets.map((o) => o.id)).is("revoked_at", null).order("registered_at");
  const rows = (data ?? []) as unknown as Row[];
  const cutoff = shiftCutoff();

  return (
    <div className="flex flex-col gap-12">
      <header className="flex flex-col gap-2">
        <h1 className="page-title">Perangkat kasir</h1>
        <ExportLink name="perangkat" />
        <p className="lead max-w-2xl">
          Tablet di kasir dipakai bergantian: staff memilih namanya dan mengetik PIN 6 angka, sehingga setiap klaim tercatat
          atas nama orang yang bertugas. Layar terkunci sendiri setelah {IDLE_MINUTES} menit tidak disentuh.
        </p>
      </header>

      <section className="flex flex-col gap-4 border border-outline-variant bg-white p-6" aria-labelledby="ini">
        <h2 id="ini" className="section-title">Perangkat ini</h2>
        {here ? (
          <>
            <p>Terdaftar sebagai <b>{here.label}</b> di {outletLabel(here.outlets)}.</p>
            <div className="flex flex-col gap-3 md:flex-row">
              <Link href="/kasir" className="btn btn-dark md:!w-auto md:px-8">Buka layar kasir</Link>
              <form action={forgetThisDevice}><button className="btn btn-outline md:!w-auto md:px-8">Lepas dari browser ini</button></form>
            </div>
          </>
        ) : (
          <>
            <p className="text-[15px] text-on-surface-variant">Buka halaman ini di tablet kasir, lalu daftarkan. Setelah terdaftar, akun kamu otomatis keluar dari browser ini dan layar kasir langsung terbuka untuk staff.</p>
            <ActionForm action={registerDevice} submit="Daftarkan perangkat ini" pendingLabel="Mendaftarkan..." className="grid gap-4 md:grid-cols-2">
              <label className="field"><span className="label">Outlet</span>
                <select name="outlet" className="field-input">
                  {outlets.map((o) => <option key={o.id} value={o.id}>{outletLabel(o)}</option>)}
                </select></label>
              <label className="field"><span className="label">Nama perangkat</span>
                <input name="label" className="field-input" maxLength={40} placeholder="Tablet kasir 1" /></label>
            </ActionForm>
          </>
        )}
      </section>

      <SelectionProvider action={deleteDevices}>
        <section className="card flex flex-col gap-4 p-5 md:p-6" aria-label="Perangkat terdaftar">
          {staff.role === "superadmin" ? (
            <SelectionToolbar title="Perangkat terdaftar" ids={rows.map((d) => d.id)}
              note="Perangkat yang dipilih dihapus permanen. Perangkat yang pernah dipakai shift atau punya riwayat kasir ditolak database dan dilewati; perangkat seperti itu cukup dicabut supaya riwayat tetap utuh. Tindakan ini tidak bisa dibatalkan." />
          ) : (
            <h2 className="section-title">Perangkat terdaftar</h2>
          )}
          {rows.length === 0 && <p className="text-on-surface-variant">Belum ada perangkat.</p>}
          <ul className="lined">
            {rows.map((d) => {
              const open = d.device_shifts.find((s) => !s.ended_at && s.started_at > cutoff);
              const outlet = outlets.find((o) => o.id === d.outlet_id);
              return (
                <SelectableRow key={d.id} id={d.id} title={d.label} variant="flush">
                  <div className="grid gap-3 md:grid-cols-[1fr_auto] md:items-center">
                    <div>
                      <p><b className="font-semibold">{d.label}</b>{here?.id === d.id && <span className="label label-accent ml-2">perangkat ini</span>}</p>
                      <p className="text-sm text-on-surface-variant">
                        {outlet ? outletLabel(outlet) : ""} · {open ? `Shift ${open.staff_accounts.name} sejak ${fmt(open.started_at)}` : "Terkunci"}
                        {d.last_seen_at ? ` · terakhir aktif ${fmt(d.last_seen_at)}` : ""}
                      </p>
                    </div>
                    <div className="flex gap-4">
                      {open && (
                        <form action={endDeviceShift}><input type="hidden" name="id" value={d.id} />
                          <button className="text-link !min-h-10 text-sm">Akhiri shift</button></form>
                      )}
                      <form action={revokeDevice}><input type="hidden" name="id" value={d.id} />
                        <button className="text-link !min-h-10 text-sm text-error">Cabut</button></form>
                    </div>
                  </div>
                </SelectableRow>
              );
            })}
          </ul>
        </section>
      </SelectionProvider>
    </div>
  );
}
