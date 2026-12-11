import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { NewPackageForm } from "./new-form";

export const metadata: Metadata = { title: "Paket baru · Admin Samsara", robots: { index: false } };
export const instant = false;

export default async function PaketBaruPage() {
  await requireStaff(["superadmin"]);
  const db = adminClient();
  const [{ data: templates }, { data: outlets }] = await Promise.all([
    db.from("package_templates").select("code, name, description").order("created_at"),
    db.from("outlets").select("id, name, city").neq("status", "inactive").order("name"),
  ]);
  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <header className="flex flex-col gap-3">
        <Link href="/admin/paket" className="text-link self-start !min-h-0">← Semua paket</Link>
        <p className="label label-accent">Langkah awal</p>
        <h1 className="page-title">Paket baru</h1>
        <p className="lead">Pilih titik awal. Semua isinya bisa diubah di pembuat paket sebelum diterbitkan.</p>
      </header>
      <NewPackageForm templates={templates ?? []} outlets={outlets ?? []} />
    </div>
  );
}
