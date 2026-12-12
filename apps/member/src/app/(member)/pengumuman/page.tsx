import type { Metadata } from "next";
import Link from "next/link";
import { fmtWib } from "@/lib/dates";
import { requireMember } from "@/lib/member";
import { adminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Pengumuman · Samsara Membership" };
export const instant = false;

export default async function PengumumanListPage() {
  const m = await requireMember();
  // Pengumuman yang sampai ke member ini = baris inbox kategori pengumuman.
  const { data } = await adminClient().from("notifications").select("id, source_id, title, body, created_at, read_at")
    .eq("member_id", m.id).eq("source_type", "announcement").order("created_at", { ascending: false }).limit(50);
  const rows = data ?? [];
  return (
    <div className="wrap flex max-w-[860px] flex-col gap-8 pb-12 pt-6 md:pt-12">
      <header className="flex flex-col gap-2">
        <Link href="/beranda" className="label inline-flex min-h-11 w-fit items-center hover:underline">← Beranda</Link>
        <h1 className="page-title">Pengumuman</h1>
        <p className="lead">Kabar menu baru, outlet, dan Samsara Group.</p>
      </header>
      {rows.length === 0 ? <p className="border border-dashed border-outline-variant p-4 text-sm text-on-surface-variant">Belum ada pengumuman.</p> : (
        <ul className="lined">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/pengumuman/${r.source_id}`} className="flex flex-col gap-1 py-4 hover:bg-surface-low">
                <span className="label">{fmtWib(r.created_at)}{r.read_at ? "" : " · baru"}</span>
                <b className="text-[18px] font-bold uppercase leading-tight">{r.title}</b>
                <span className="line-clamp-2 text-sm text-on-surface-variant">{r.body}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
