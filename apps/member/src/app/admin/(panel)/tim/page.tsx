import type { Metadata } from "next";
import Link from "next/link";
import { outletLabel } from "@/lib/outlets";
import { ROLE_LABEL, requireStaff, type StaffRole } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { NewStaffForm } from "./new-staff-form";
import { ExportLink } from "@/components/export-link";
import { Icon } from "../admin-icons";

export const metadata: Metadata = { title: "Tim · Admin Samsara", robots: { index: false } };
export const instant = false;

type Row = {
  id: string; name: string; role: StaffRole; email: string | null; status: string; auth_user_id: string | null;
  switch_pin_hash: string | null; outlet_id: string | null; outlets: { name: string; city: string | null } | null;
};

const ORDER: StaffRole[] = ["superadmin", "admin", "staff"];
const ROLE_TONE: Record<StaffRole, string> = { superadmin: "bg-charcoal text-white", admin: "bg-terracotta text-white", staff: "bg-black/6 text-on-surface" };
const AVATAR_TONE: Record<StaffRole, string> = { superadmin: "bg-[#5a4a3f] text-white", admin: "bg-terracotta text-white", staff: "bg-warm-sand text-white" };
const FILTERS: [string, string][] = [["", "Semua"], ["superadmin", "Superadmin"], ["admin", "Admin outlet"], ["staff", "Staff"]];
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

export default async function TimPage({ searchParams }: PageProps<"/admin/tim">) {
  const actor = await requireStaff(["superadmin"]);
  const isSuper = actor.role === "superadmin";
  const sp = await searchParams;
  const db = adminClient();
  // Admin outlet hanya melihat staff kasir di outletnya sendiri.
  let accounts = db.from("staff_accounts").select("id, name, role, email, status, auth_user_id, switch_pin_hash, outlet_id, outlets(name, city)");
  let outletQuery = db.from("outlets").select("id, name, city").neq("status", "inactive");
  if (!isSuper) {
    accounts = accounts.eq("role", "staff").eq("outlet_id", actor.outlet_id ?? "00000000-0000-0000-0000-000000000000");
    outletQuery = outletQuery.eq("id", actor.outlet_id ?? "00000000-0000-0000-0000-000000000000");
  }
  const [{ data }, { data: outlets }] = await Promise.all([accounts.order("name"), outletQuery.order("name")]);
  const rows = (data ?? []) as unknown as Row[];
  const role = FILTERS.find(([v]) => v && v === sp.peran)?.[0] ?? "";
  const q = (typeof sp.q === "string" ? sp.q : "").trim().slice(0, 60).toLowerCase();
  const shown = rows.filter((r) => (!role || r.role === role) && (!q || r.name.toLowerCase().includes(q) || (r.email ?? "").toLowerCase().includes(q)));
  const groups = new Map<string, Row[]>();
  for (const r of [...shown].sort((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role))) {
    const key = r.outlets ? outletLabel(r.outlets) : "Semua outlet";
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const noPin = rows.filter((r) => r.status === "active" && r.role === "staff" && !r.switch_pin_hash).length;
  const href = (v: string) => { const p = new URLSearchParams(); if (v) p.set("peran", v); if (q) p.set("q", q); const t = p.toString(); return t ? `/admin/tim?${t}` : "/admin/tim"; };

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-0 flex-col gap-2">
          <p className="label label-accent">{rows.filter((r) => r.status === "active").length} akun aktif{noPin ? ` · ${noPin} belum punya PIN` : ""}</p>
          <h1 className="page-title">Tim</h1>
          <p className="lead max-w-2xl">
            {isSuper
              ? "Satu akun per orang, supaya setiap klaim dan perubahan tercatat atas nama yang melakukannya."
              : "Staff kasir di outlet kamu. Ganti PIN atau buka PIN yang terkunci. Akun baru dibuat oleh superadmin."}
          </p>
        </div>
        {isSuper && <ExportLink name="tim" button label="Unduh CSV" icon={<Icon name="unduh" size={18} />} />}
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start lg:gap-8">
        <section className="card overflow-hidden" aria-label="Daftar akun">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 md:p-5">
            <form action="/admin/tim" role="search">
              {role && <input type="hidden" name="peran" value={role} />}
              <label className="sr-only" htmlFor="tim-q">Cari akun</label>
              <input id="tim-q" name="q" type="search" defaultValue={q} placeholder="Cari nama atau email…" maxLength={60} className="admin-chip w-[240px] max-w-full cursor-text" />
            </form>
            {isSuper && <nav aria-label="Filter peran" className="flex flex-wrap gap-2">
              {FILTERS.map(([v, label]) => (
                <Link key={v} href={href(v)} aria-current={role === v ? "page" : undefined}
                  className="label min-h-10 inline-flex items-center border border-outline-variant px-4 aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-white">{label}</Link>
              ))}
            </nav>}
          </div>
          {groups.size === 0 && <p className="border-t border-black/8 p-5 text-on-surface-variant">Tidak ada akun yang cocok.</p>}
          {[...groups].map(([outlet, list]) => (
            <div key={outlet}>
              <h2 className="flex items-center gap-2 border-t border-black/8 bg-surface-low px-5 py-3 font-mono text-[12px] font-medium uppercase tracking-[.06em] text-on-surface-variant">
                {outlet !== "Semua outlet" && <Icon name="lokasi" size={14} />}{outlet}
              </h2>
              <ul>
                {list.map((r) => {
                  const needPin = r.role === "staff" && !r.switch_pin_hash && r.status === "active";
                  return (
                    <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-black/8 px-5 py-3.5">
                      <span aria-hidden="true" className={`grid size-11 shrink-0 place-items-center rounded-full text-[14px] font-bold ${AVATAR_TONE[r.role]}`}>{initials(r.name)}</span>
                      <span className={`min-w-0 flex-1 basis-40 ${r.status === "active" ? "" : "text-on-surface-variant line-through"}`}>
                        <b className="block truncate font-semibold">{r.name}</b>
                        {needPin
                          ? <span className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-[12px] font-semibold text-amber-900"><Icon name="peringatan" size={13} />Belum punya PIN kasir</span>
                          : <span className="block truncate text-sm text-on-surface-variant">{r.email ?? "Masuk di perangkat kasir"}</span>}
                      </span>
                      <span className="flex flex-wrap items-center gap-2">
                        <span className={`inline-flex rounded-full px-3 py-1 text-[12px] font-semibold ${ROLE_TONE[r.role]}`}>{ROLE_LABEL[r.role]}</span>
                        {r.status !== "active" && <span className="inline-flex rounded-full bg-stone-100 px-3 py-1 text-[12px] font-semibold text-stone-600">Nonaktif</span>}
                        {r.status === "active" && r.role !== "staff" && !r.auth_user_id && <span className="inline-flex rounded-full bg-amber-50 px-3 py-1 text-[12px] font-semibold text-amber-900">Belum aktivasi</span>}
                      </span>
                      <Link href={`/admin/tim/${r.id}`} className="btn btn-outline !min-h-10 !w-auto gap-2 px-4">
                        {needPin ? "Atur PIN" : <><Icon name="ubah" size={16} />Ubah</>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>

        {isSuper && (
          <section className="card flex flex-col gap-4 p-5 md:p-6" aria-labelledby="baru">
            <h2 id="baru" className="section-title">Tambah akun</h2>
            <NewStaffForm staffOnly={false} outlets={(outlets ?? []).map((o) => ({ id: o.id, label: outletLabel(o) }))} />
          </section>
        )}
      </div>
    </div>
  );
}
