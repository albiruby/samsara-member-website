import { ExportLink } from "@/components/export-link";
import type { Metadata } from "next";
import Link from "next/link";
import { SelectableRow, SelectionProvider, SelectionToolbar } from "@/components/selection";
import { manageableOutlets, outletLabel, pickOutlet } from "@/lib/outlets";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { deleteMenuItems } from "./actions";
import { AddMenuForm, MenuRow, type MenuItem } from "./menu-forms";

export const metadata: Metadata = { title: "Menu · Admin Samsara", robots: { index: false } };
export const instant = false;

export default async function MenuPage({ searchParams }: PageProps<"/admin/menu">) {
  const staff = await requireStaff(["superadmin"]);
  const outlets = await manageableOutlets(staff);
  const outlet = pickOutlet(outlets, (await searchParams).outlet);
  if (!outlet) return <p className="lead">Belum ada outlet aktif.</p>;

  const { data } = await adminClient().from("menu_items")
    .select("id, name, category, esb_menu_code, is_active")
    .eq("outlet_id", outlet.id).order("category", { nullsFirst: false }).order("name");
  const items = (data ?? []) as MenuItem[];
  const categories = [...new Set(items.map((i) => i.category).filter((c): c is string => !!c))];
  const groups = new Map<string, MenuItem[]>();
  for (const i of items) groups.set(i.category ?? "Tanpa kategori", [...(groups.get(i.category ?? "Tanpa kategori") ?? []), i]);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <p className="label label-accent">{outletLabel(outlet)}</p>
        <h1 className="page-title">Menu</h1>
        <ExportLink name="menu" />
        <p className="lead max-w-2xl">Menu yang bisa dipilih di blok kuota klaim (mis. kopi Work Booster). Sementara diisi manual; nanti disinkronkan dari ESB.</p>
      </header>

      {outlets.length > 1 && (
        <nav aria-label="Pilih outlet" className="flex flex-wrap gap-2">
          {outlets.map((o) => (
            <Link key={o.id} href={`/admin/menu?outlet=${o.id}`} aria-current={o.id === outlet.id ? "page" : undefined}
              className="label border border-outline-variant px-4 py-2.5 aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-white">
              {o.name}
            </Link>
          ))}
        </nav>
      )}

      <section aria-labelledby="tambah" className="flex flex-col gap-4 border border-outline-variant bg-white p-5 md:p-6">
        <h2 id="tambah" className="section-title">Tambah menu</h2>
        <AddMenuForm outletId={outlet.id} categories={categories} />
      </section>

      {items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-outline-variant p-6 text-on-surface-variant">Belum ada menu di {outlet.name}.</p>
      ) : (
        <SelectionProvider key={outlet.id} action={deleteMenuItems}>
          {staff.role === "superadmin" && (
            <SelectionToolbar title="Daftar menu" ids={items.map((i) => i.id)}
              note="Menu yang sudah dipakai paket atau klaim tidak bisa dihapus dan akan dilewati. Tindakan ini tidak bisa dibatalkan." />
          )}
          <div className="grid gap-8 lg:grid-cols-2 lg:gap-x-12">
            {[...groups].map(([cat, rows]) => (
              <section key={cat} className="card flex flex-col gap-2 p-5 md:p-6">
                <h2 className="flex items-center gap-2.5 text-[17px] font-semibold normal-case">{cat}<span className="rounded-full bg-black/5 px-2.5 py-0.5 text-[12px] font-semibold tabular-nums">{rows.length}</span></h2>
                <div className="flex flex-col">
                  {rows.map((i) => (
                    <SelectableRow key={i.id} id={i.id} title={i.name} variant="flush">
                      <MenuRow item={i} categories={categories} />
                    </SelectableRow>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </SelectionProvider>
      )}
    </div>
  );
}
