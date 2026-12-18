import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { discardDraft } from "../../actions";
import { loadVersion, lookups } from "../../data";
import { mediaUrl } from "@/lib/upload";
import { PackageImageForm } from "../../image-form";
import { Builder } from "./builder";

export const metadata: Metadata = { title: "Pembuat paket · Admin Samsara", robots: { index: false } };
export const instant = false;

export default async function UbahPaketPage({ params }: PageProps<"/admin/paket/[id]/ubah">) {
  await requireStaff(["superadmin"]);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();

  const db = adminClient();
  const { data: pkg } = await db.from("packages").select("id, name, current_version_id").eq("id", id).maybeSingle();
  if (!pkg) notFound();
  const { data: draftRow } = await db.from("package_versions").select("id").eq("package_id", id).is("published_at", null).maybeSingle();
  // Draft dibuat lewat tombol "Ubah paket" (POST), bukan saat halaman dibuka.
  if (!draftRow) redirect(`/admin/paket/${id}`);

  const [v, l] = await Promise.all([loadVersion(draftRow.id), lookups()]);
  if (!v) notFound();
  const isNew = !pkg.current_version_id;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-3">
          <Link href={isNew ? "/admin/paket" : `/admin/paket/${id}`} className="text-link self-start !min-h-0">← {isNew ? "Semua paket" : pkg.name}</Link>
          <p className="label label-accent">{isNew ? "Paket baru · draft" : `Draft versi ${v.version_no}`}</p>
          <h1 className="page-title">Pembuat paket</h1>
        </div>
        <form action={discardDraft}>
          <input type="hidden" name="versionId" value={v.id} />
          <input type="hidden" name="packageId" value={id} />
          <button className="text-link">{isNew ? "Hapus draft paket" : "Buang perubahan"}</button>
        </form>
      </header>
      <PackageImageForm versionId={v.id} current={mediaUrl(v.image_path)} />
      {/* key: draft baru = form baru. Next menyimpan state halaman yang baru dikunjungi,
          tanpa key form draft sebelumnya bisa muncul lagi. */}
      <Builder
        key={v.id}
        outlets={l.outlets}
        menus={l.menus}
        image={mediaUrl(v.image_path)}
        init={{
          versionId: v.id, versionNo: v.version_no, isNew,
          name: pkg.name, description: v.description ?? "", terms: v.terms, price_idr: v.price_idr, duration_days: v.duration_days,
          outlet_ids: v.outlet_ids,
          blocks: v.benefit_blocks.map((b) => ({ type: b.type, params: b.params, menu_item_ids: b.benefit_block_menu_items.map((m) => m.menu_item_id) })),
        }}
      />
    </div>
  );
}
