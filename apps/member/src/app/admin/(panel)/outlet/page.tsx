import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { saveOutlet } from "./actions";
import { DAYS, DAY_LABEL } from "./days";
import { ExportLink } from "@/components/export-link";

export const metadata: Metadata = { title: "Outlet · Admin Samsara", robots: { index: false } };
export const instant = false;

type Outlet = {
  id: string; code: string; name: string; city: string | null; address: string | null; status: string;
  esb_branch_code: string | null; opening_hours: Record<string, [string, string]>;
};

const STATUS_LABEL: Record<string, string> = { active: "Aktif", coming_soon: "Segera buka", inactive: "Nonaktif" };

function OutletFields({ o }: { o?: Outlet }) {
  return (
    <>
      <input type="hidden" name="id" value={o?.id ?? ""} />
      <div className="grid gap-4 md:grid-cols-3">
        <label className="field"><span className="label">Kode</span>
          <input name="code" className="field-input font-mono uppercase" defaultValue={o?.code} maxLength={16} placeholder="SMS-BGR" /></label>
        <label className="field"><span className="label">Nama</span>
          <input name="name" className="field-input" defaultValue={o?.name} maxLength={60} placeholder="Samsara" /></label>
        <label className="field"><span className="label">Kota</span>
          <input name="city" className="field-input" defaultValue={o?.city ?? ""} maxLength={40} /></label>
        <label className="field md:col-span-2"><span className="label">Alamat</span>
          <input name="address" className="field-input" defaultValue={o?.address ?? ""} maxLength={200} /></label>
        <label className="field"><span className="label">Status</span>
          <select name="status" className="field-input" defaultValue={o?.status ?? "active"}>
            {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select></label>
        <label className="field"><span className="label">Kode cabang ESB <span className="normal-case tracking-normal">(fase 3)</span></span>
          <input name="esb" className="field-input font-mono" defaultValue={o?.esb_branch_code ?? ""} maxLength={40} /></label>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="label mb-2">Jam buka</legend>
        {DAYS.map((d) => {
          const h = o?.opening_hours?.[d];
          return (
            <div key={d} className="grid grid-cols-[80px_1fr_1fr_auto] items-center gap-3">
              <span className="text-sm font-semibold">{DAY_LABEL[d]}</span>
              <input name={`${d}_from`} type="time" className="field-input !min-h-11" defaultValue={h?.[0] ?? ""} aria-label={`${DAY_LABEL[d]} buka`} />
              <input name={`${d}_to`} type="time" className="field-input !min-h-11" defaultValue={h?.[1] ?? ""} aria-label={`${DAY_LABEL[d]} tutup`} />
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name={`${d}_closed`} defaultChecked={!!o && !h} className="size-4 accent-[var(--primary)]" /> Tutup
              </label>
            </div>
          );
        })}
      </fieldset>
    </>
  );
}

export default async function OutletPage() {
  await requireStaff(["superadmin"]);
  const { data } = await adminClient().from("outlets")
    .select("id, code, name, city, address, status, esb_branch_code, opening_hours").order("status").order("name");
  const outlets = (data ?? []) as Outlet[];

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-col gap-2">
        <p className="label label-accent">{outlets.filter((o) => o.status === "active").length} outlet aktif</p>
        <h1 className="page-title">Outlet</h1>
          <ExportLink name="outlet" />
        <p className="lead max-w-2xl">Outlet nonaktif tidak muncul di pilihan paket, scan, dan undangan. Riwayatnya tetap tersimpan.</p>
      </header>

      <ul className="lined">
        {outlets.map((o) => (
          <li key={o.id}>
            <details className="group py-4">
              <summary className="grid cursor-pointer list-none grid-cols-[1fr_auto] items-baseline gap-4">
                <span><b className="font-bold uppercase">{o.name}</b> <span className="text-on-surface-variant">{o.city}</span>
                  <span className="label ml-3">{o.code}</span></span>
                <span className={`label ${o.status === "active" ? "text-[#2f5a34]" : ""}`}>{STATUS_LABEL[o.status]} <span className="group-open:hidden">· ubah</span></span>
              </summary>
              <div className="mt-5">
                <ActionForm action={saveOutlet} submit="Simpan outlet"><OutletFields o={o} /></ActionForm>
              </div>
            </details>
          </li>
        ))}
      </ul>

      <section className="flex flex-col gap-4" aria-labelledby="baru">
        <h2 id="baru" className="section-title">Tambah outlet</h2>
        <ActionForm action={saveOutlet} submit="Tambah outlet"><OutletFields /></ActionForm>
      </section>
    </div>
  );
}
