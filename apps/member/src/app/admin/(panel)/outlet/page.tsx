import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { wibToday } from "@/lib/dates";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { MAX_OUTLET_PHOTOS, listOutletPhotos } from "@/lib/outlet-photos";
import { deleteOutlet, removeOutletPhoto, saveOutlet } from "./actions";
import { PhotoUploader } from "./photo-uploader";
import { DAYS, DAY_LABEL } from "./days";
import { ExportLink } from "@/components/export-link";
import { Icon } from "../admin-icons";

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
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="label mb-2">Jam buka</legend>
        {DAYS.map((d) => {
          const h = o?.opening_hours?.[d];
          return (
            <div key={d} className="grid grid-cols-[56px_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[80px_minmax(0,1fr)_minmax(0,1fr)_auto] sm:gap-3">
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

const FILTERS = [["", "Semua"], ["active", "Aktif"], ["coming_soon", "Segera buka"], ["inactive", "Nonaktif"]] as const;
const TONE: Record<string, string> = {
  active: "bg-emerald-50 text-emerald-800", coming_soon: "bg-amber-50 text-amber-900", inactive: "bg-stone-100 text-stone-600",
};
const DAY_BY_INDEX = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

const todayHours = (o: Outlet, today: string) => {
  if (!o.opening_hours || Object.keys(o.opening_hours).length === 0) return "Belum diatur";
  const h = o.opening_hours[DAY_BY_INDEX[new Date(`${today}T12:00:00Z`).getUTCDay()]];
  return h ? `${h[0].replace(":", ".")} - ${h[1].replace(":", ".")}` : "Tutup";
};

export default async function OutletPage({ searchParams }: PageProps<"/admin/outlet">) {
  await requireStaff(["superadmin"]);
  const sp = await searchParams;
  const { data } = await adminClient().from("outlets")
    .select("id, code, name, city, address, status, esb_branch_code, opening_hours").order("status").order("name");
  const outlets = (data ?? []) as Outlet[];
  const status = FILTERS.find(([v]) => v && v === sp.status)?.[0] ?? "";
  const q = (typeof sp.q === "string" ? sp.q : "").trim().slice(0, 60).toLowerCase();
  const editing = outlets.find((o) => o.id === sp.edit);
  const today = wibToday();
  const photos = editing ? await listOutletPhotos(editing.id) : [];

  const count = (v: string) => outlets.filter((o) => !v || o.status === v).length;
  const rows = outlets.filter((o) => (!status || o.status === status)
    && (!q || [o.name, o.city ?? "", o.code, o.esb_branch_code ?? ""].some((x) => x.toLowerCase().includes(q))));
  const href = (v: string) => (v ? `/admin/outlet?status=${v}` : "/admin/outlet");
  const soon = count("coming_soon");

  return (
    <div className="flex flex-col gap-7">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-0 flex-col gap-2">
          <p className="label label-accent">{count("active")} outlet aktif{soon ? ` · ${soon} segera buka` : ""}</p>
          <h1 className="page-title">Outlet</h1>
          <p className="lead max-w-2xl">Outlet nonaktif tidak muncul di pilihan paket, scan, dan undangan. Riwayatnya tetap tersimpan.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <ExportLink name="outlet" button label="Unduh CSV" icon={<Icon name="unduh" size={18} />} />
          <a href="#baru" className="btn btn-dark !w-auto px-6"><Icon name="tambah" size={18} />Tambah outlet</a>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filter status" className="flex flex-wrap gap-2">
          {FILTERS.map(([v, label]) => (
            <Link key={v} href={href(v)} aria-current={status === v ? "page" : undefined}
              className="label min-h-10 inline-flex items-center gap-2 border border-outline-variant px-4 aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-white">
              {v && <span className={`size-2 rounded-full ${v === "active" ? "bg-emerald-500" : v === "coming_soon" ? "bg-amber-500" : "bg-stone-400"}`} />}
              {label} · {count(v)}
            </Link>
          ))}
        </nav>
        <form action="/admin/outlet" role="search">
          {status && <input type="hidden" name="status" value={status} />}
          <label className="sr-only" htmlFor="outlet-q">Cari outlet</label>
          <input id="outlet-q" name="q" type="search" defaultValue={q} placeholder="Cari nama, kota, atau kode…" maxLength={60} className="admin-chip w-[260px] max-w-full cursor-text" />
        </form>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-outline-variant p-6 text-on-surface-variant">{outlets.length ? "Tidak ada outlet yang cocok dengan filter." : "Belum ada outlet."}</p>
      ) : (
        <section className="card relative overflow-x-auto p-2 md:p-3" aria-label="Daftar outlet">
          <table className="dash-table w-full min-w-[860px] text-left">
            <thead><tr><th>Outlet</th><th>Kode</th><th>Kota</th><th>Jam buka hari ini</th><th>Kode ESB</th><th>Status</th><th className="text-right">Aksi</th></tr></thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.id}>
                  <td className="font-semibold"><span className="flex items-center gap-3"><Icon name="outlet" size={22} className="shrink-0 text-on-surface-variant" />{o.name}</span></td>
                  <td><code className="rounded-md bg-black/5 px-2 py-1 font-mono text-[13px]">{o.code}</code></td>
                  <td>{o.city ?? "—"}</td>
                  <td className="tabular-nums text-on-surface-variant">{todayHours(o, today)}</td>
                  <td>{o.esb_branch_code ?? <i className="text-on-surface-variant">Belum diisi</i>}</td>
                  <td><span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold ${TONE[o.status] ?? TONE.inactive}`}><span className="size-1.5 rounded-full bg-current" />{STATUS_LABEL[o.status] ?? o.status}</span></td>
                  <td className="text-right">
                    <div className="flex items-center justify-end gap-4">
                      <Link href={`/admin/outlet?edit=${o.id}#ubah`} className="btn btn-outline !min-h-10 !w-auto gap-2 px-4"><Icon name="ubah" size={16} />Ubah</Link>
                      <Link href={`/admin/outlet?edit=${o.id}#hapus`} className="text-link text-sm text-error">Hapus</Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <p className="flex items-center gap-3 rounded-xl border border-outline-variant bg-surface-container px-4 py-3 text-[15px]">
        <Icon name="info" size={20} className="shrink-0 text-on-surface-variant" />Kode cabang ESB digunakan untuk sinkronisasi POS otomatis pada Fase 3.
      </p>

      {editing && (
        <section id="ubah" className="card flex scroll-mt-6 flex-col gap-4 p-5 md:p-6" aria-labelledby="ubah-h">
          <div className="flex items-center justify-between gap-4">
            <h2 id="ubah-h" className="section-title">Ubah outlet {editing.name}</h2>
            <Link href="/admin/outlet" className="text-link !min-h-0">Tutup</Link>
          </div>
          <ActionForm key={editing.id} action={saveOutlet} submit="Simpan outlet"><OutletFields o={editing} /></ActionForm>
        </section>
      )}

      {editing && (
        <section id="hapus" className="card flex scroll-mt-6 flex-col gap-4 p-5 md:p-6" aria-labelledby="hapus-h">
          <h2 id="hapus-h" className="section-title text-error">Hapus outlet {editing.name} permanen</h2>
          <p className="text-[15px] text-on-surface-variant">
            Hanya outlet yang belum punya member, tim, perangkat, paket, pembayaran, menu, event, atau riwayat lain yang bisa dihapus.
            Untuk outlet yang sudah dipakai, ubah statusnya menjadi Nonaktif supaya riwayat tetap utuh.
          </p>
          <ActionForm action={deleteOutlet} submit="Hapus permanen" pendingLabel="Menghapus..." variant="outline"
            confirm={`Hapus outlet ${editing.name} permanen? Tindakan ini tidak bisa dibatalkan.`}>
            <input type="hidden" name="id" value={editing.id} />
            <label className="field"><span className="label">Ketik HAPUS untuk konfirmasi</span>
              <input name="confirm" className="field-input" autoComplete="off" maxLength={10} /></label>
          </ActionForm>
        </section>
      )}

      {editing && (
        <section id="foto" className="card flex scroll-mt-6 flex-col gap-4 p-5 md:p-6" aria-labelledby="foto-h">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id="foto-h" className="section-title">Foto suasana {editing.name}</h2>
            <p className="text-sm text-on-surface-variant">{photos.length}/{MAX_OUTLET_PHOTOS} foto</p>
          </div>
          <p className="text-[15px] text-on-surface-variant">Tampil bergantian di beranda member bersama foto outlet lain. Outlet tanpa foto dilewati. Pakai foto lanskap, minimal 1200 px lebar.</p>
          {photos.length > 0 && (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {photos.map((p, i) => (
                <li key={p.path} className="flex flex-col gap-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt={`Foto ${i + 1} ${editing.name}`} loading="lazy" className="aspect-[4/3] w-full rounded-xl object-cover" />
                  <ActionForm action={removeOutletPhoto} submit="Hapus" pendingLabel="Menghapus..." variant="outline" confirm="Hapus foto ini?" className="flex flex-col gap-2">
                    <input type="hidden" name="id" value={editing.id} />
                    <input type="hidden" name="path" value={p.path} />
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
          <PhotoUploader outletId={editing.id} room={MAX_OUTLET_PHOTOS - photos.length} />
        </section>
      )}

      <section id="baru" className="card flex scroll-mt-6 flex-col gap-4 p-5 md:p-6" aria-labelledby="baru-h">
        <h2 id="baru-h" className="section-title">Tambah outlet</h2>
        <ActionForm action={saveOutlet} submit="Tambah outlet"><OutletFields /></ActionForm>
      </section>
    </div>
  );
}
