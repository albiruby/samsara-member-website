import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { requireMember } from "@/lib/member";
import { adminClient } from "@/lib/supabase/admin";
import { openNotification, readAll } from "./actions";

export const metadata: Metadata = { title: "Inbox · Samsara Membership" };
export const instant = false;

const CATEGORY: Record<string, string> = {
  package: "Paket", event: "Undangan", announcement: "Pengumuman", account: "Sistem", feedback: "Masukan",
};

const TZ = "Asia/Jakarta";
const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
// "5 menit lalu", "2 jam lalu", "kemarin", lalu tanggal.
function ago(iso: string) {
  const d = new Date(iso);
  const min = Math.floor((Date.now() - d.getTime()) / 60000);
  if (min < 1) return "Baru saja";
  if (min < 60) return `${min} menit lalu`;
  if (min < 24 * 60 && ymd(d) === ymd(new Date())) return `${Math.floor(min / 60)} jam lalu`;
  if (ymd(d) === ymd(new Date(Date.now() - 864e5))) return "Kemarin";
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: TZ }).format(d);
}

const FILTERS = [["", "Semua"], ["baru", "Belum dibaca"], ["pengumuman", "Pengumuman"]] as const;

export default async function NotifikasiPage({ searchParams }: PageProps<"/notifikasi">) {
  const m = await requireMember();
  const f = (await searchParams).f;
  const filter = FILTERS.find(([k]) => k && k === f)?.[0] ?? "";
  const { data } = await adminClient().from("notifications")
    .select("id, category, title, body, link_path, created_at, read_at")
    .eq("member_id", m.id).order("created_at", { ascending: false }).limit(100);
  const all = data ?? [];
  const unread = all.filter((n) => !n.read_at).length;
  const list = all.filter((n) => (filter === "baru" ? !n.read_at : filter === "pengumuman" ? n.category === "announcement" : true));

  return (
    <>
      <PageHeader title="Inbox" right={unread > 0 ? (
        <form action={readAll}><button className="min-h-10 shrink-0 text-xs font-semibold text-brass hover:underline">Tandai dibaca</button></form>
      ) : undefined} />

      <nav aria-label="Saring pesan" className="m-wrap m-tabs flex gap-2 overflow-x-auto py-4">
        {FILTERS.map(([k, label]) => (
          <Link key={k} href={k ? `/notifikasi?f=${k}` : "/notifikasi"} aria-current={filter === k ? "page" : undefined}
            className={`inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-xs font-semibold transition-colors ${filter === k ? "bg-pine text-white" : "border border-hairline bg-white text-pine"}`}>
            {label}{k === "baru" ? ` (${unread})` : ""}
          </Link>
        ))}
      </nav>

      <div className="m-wrap">
        {list.length === 0 ? (
          <p className="samsara-card p-4 text-sm text-muted">
            {all.length ? "Tidak ada pesan untuk saringan ini." : "Belum ada pesan. Info paket, undangan event, dan pengumuman akan muncul di sini."}
          </p>
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3">
            {list.map((n) => (
              <li key={n.id}>
                <form action={openNotification}>
                  <input type="hidden" name="id" value={n.id} />
                  <input type="hidden" name="link" value={n.link_path ?? ""} />
                  <button className="samsara-card flex w-full items-center justify-between gap-3 p-4 text-left">
                    <span className="min-w-0 space-y-1">
                      <span className="flex items-center gap-2">
                        {!n.read_at && <span className="size-2 shrink-0 rounded-full bg-pine" aria-hidden="true" />}
                        <span className={`samsara-mono-label ${n.read_at ? "text-muted" : "text-brass"}`}>
                          {CATEGORY[n.category] ?? "Info"} · {ago(n.created_at)}{n.read_at ? "" : <span className="sr-only"> · belum dibaca</span>}
                        </span>
                      </span>
                      <span className={`block break-words text-sm ${n.read_at ? "font-medium text-pine/80" : "font-bold text-pine"}`}>{n.title}</span>
                      <span className="line-clamp-2 block whitespace-pre-line break-words text-xs leading-relaxed text-muted">{n.body}</span>
                    </span>
                    <ChevronRight className={`size-4 shrink-0 ${n.link_path ? "text-brass" : "text-transparent"}`} aria-hidden="true" />
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
