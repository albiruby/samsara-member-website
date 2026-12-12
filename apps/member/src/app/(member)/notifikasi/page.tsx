import type { Metadata } from "next";
import { fmtWib } from "@/lib/dates";
import { requireMember } from "@/lib/member";
import { adminClient } from "@/lib/supabase/admin";
import { openNotification, readAll } from "./actions";

export const metadata: Metadata = { title: "Inbox · Samsara Membership" };
export const instant = false;

const CATEGORY: Record<string, string> = {
  package: "Paket", event: "Undangan", announcement: "Pengumuman", account: "Akun", feedback: "Masukan",
};

export default async function NotifikasiPage() {
  const m = await requireMember();
  const { data } = await adminClient().from("notifications")
    .select("id, category, title, body, link_path, created_at, read_at")
    .eq("member_id", m.id).order("created_at", { ascending: false }).limit(100);
  const list = data ?? [];
  const unread = list.filter((n) => !n.read_at).length;

  return (
    <div className="wrap flex max-w-[760px] flex-col gap-6 pb-12 pt-6 md:pt-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <p className="label label-accent">{unread ? `${unread} belum dibaca` : "Semua sudah dibaca"}</p>
          <h1 className="page-title">Inbox</h1>
        </div>
        {unread > 0 && <form action={readAll}><button className="text-link">Tandai semua dibaca</button></form>}
      </header>

      {list.length === 0 && <p className="m-card lead">Belum ada pesan. Info paket, undangan event, dan pengumuman akan muncul di sini.</p>}
      {list.length > 0 && <ul className="m-card !py-1 lined">
        {list.map((n) => (
          <li key={n.id}>
            <form action={openNotification}>
              <input type="hidden" name="id" value={n.id} />
              <input type="hidden" name="link" value={n.link_path ?? ""} />
              <button className={`grid w-full grid-cols-[12px_1fr] gap-3 py-4 text-left ${n.read_at ? "text-on-surface-variant" : ""}`}>
                <span aria-hidden="true" className={`mt-2 size-2 rounded-full ${n.read_at ? "" : "bg-terracotta"}`} />
                <span className="flex flex-col gap-1">
                  <span className="label">{CATEGORY[n.category] ?? "Info"} · {fmtWib(n.created_at)}{n.read_at ? "" : " · baru"}</span>
                  <span className={`text-[17px] leading-snug ${n.read_at ? "" : "font-bold text-on-surface"}`}>{n.title}</span>
                  <span className="whitespace-pre-line text-[15px] leading-relaxed">{n.body}</span>
                  {n.link_path && <span className="text-link !min-h-0 text-sm">Buka →</span>}
                </span>
              </button>
            </form>
          </li>
        ))}
      </ul>}
    </div>
  );
}
