import type { Metadata } from "next";
import Link from "next/link";
import { fmtWib } from "@/lib/dates";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Log audit · Admin Samsara", robots: { index: false } };
export const instant = false;

const PAGE = 100;

const GROUPS: Record<string, string> = {
  member: "Member", assignment: "Paket member", payment: "Pembayaran", staff: "Tim", package: "Paket",
  event: "Event", announcement: "Pengumuman", device: "Perangkat", outlet: "Outlet", settings: "Pengaturan",
  holiday: "Libur", feedback: "Masukan", report: "Ekspor laporan", pin: "Reset PIN", menu: "Menu", usage: "Pembatalan klaim",
};

type Row = { id: number; action: string; entity: string; entity_id: string | null; before_data: unknown; after_data: unknown; created_at: string; staff_accounts: { name: string } | null };

// Jejak perubahan oleh tim. Hanya dibaca; tidak ada yang bisa mengubah atau menghapus dari aplikasi.
export default async function AuditPage({ searchParams }: PageProps<"/admin/audit">) {
  await requireStaff(["superadmin"]);
  const sp = await searchParams;
  const group = typeof sp.g === "string" && sp.g in GROUPS ? sp.g : null;
  const before = typeof sp.before === "string" && /^\d+$/.test(sp.before) ? Number(sp.before) : null;
  let q = adminClient().from("audit_logs")
    .select("id, action, entity, entity_id, before_data, after_data, created_at, staff_accounts(name)")
    .order("id", { ascending: false }).limit(PAGE);
  if (group) q = q.like("action", `${group}.%`);
  if (before) q = q.lt("id", before);
  const { data } = await q;
  const rows = (data ?? []) as unknown as Row[];
  const link = (g: string | null, b?: number) => `/admin/audit?${new URLSearchParams({ ...(g ? { g } : {}), ...(b ? { before: String(b) } : {}) })}`;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="page-title">Log audit</h1>
        <p className="lead max-w-2xl">Siapa mengubah apa dan kapan. Klaim dan kunjungan tercatat di Log klaim.</p>
      </header>
      <nav aria-label="Filter" className="flex flex-wrap gap-2">
        {[[null, "Semua"], ...Object.entries(GROUPS)].map(([g, l]) => (
          <Link key={l} href={link(g)} aria-current={group === g ? "page" : undefined}
            className="label border border-outline-variant px-3 py-2 aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-white">{l}</Link>
        ))}
      </nav>
      {rows.length === 0 && <p className="text-on-surface-variant">Tidak ada catatan.</p>}
      <ul className="card lined px-5 text-[15px]">
        {rows.map((r) => (
          <li key={r.id} className="grid gap-1 py-3 md:grid-cols-[170px_160px_1fr] md:gap-4">
            <span className="font-mono text-sm">{fmtWib(r.created_at)}</span>
            <span className="font-semibold">{r.staff_accounts?.name ?? "Sistem"}</span>
            <span className="min-w-0">
              <span className="font-mono text-sm">{r.action}</span>
              {r.entity === "members" && r.entity_id && <Link href={`/admin/member/${r.entity_id}`} className="text-link !min-h-0 ml-2 text-sm">member</Link>}
              {(r.before_data != null || r.after_data != null) && (
                <details className="mt-1">
                  <summary className="label cursor-pointer">Detail</summary>
                  <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all bg-surface-low p-3 text-xs">
                    {r.before_data != null ? `sebelum: ${JSON.stringify(r.before_data, null, 1)}\n` : ""}
                    {r.after_data != null ? `sesudah: ${JSON.stringify(r.after_data, null, 1)}` : ""}
                  </pre>
                </details>
              )}
            </span>
          </li>
        ))}
      </ul>
      {rows.length === PAGE && <Link href={link(group, rows[rows.length - 1].id)} className="text-link self-start">Lebih lama →</Link>}
    </div>
  );
}
