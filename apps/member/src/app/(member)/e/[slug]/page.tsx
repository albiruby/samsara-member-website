import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { fmtEventTime, placeLabel } from "@/lib/events";
import { currentMember } from "@/lib/member";
import { adminClient } from "@/lib/supabase/admin";
import { joinEventByLink } from "./actions";

export const metadata: Metadata = { title: "Undangan acara · Samsara Membership", robots: { index: false } };
export const instant = false;

// Link event yang dibagikan superadmin. Halaman ini hanya membaca; member baru masuk daftar
// undangan setelah menekan tombol (server action), bukan karena link dibuka atau di-preview.
export default async function EventLinkPage({ params }: PageProps<"/e/[slug]">) {
  const { slug } = await params;
  if (!/^[A-Za-z0-9]{6,32}$/.test(slug)) redirect("/undangan");
  const member = await currentMember();
  if (!member) redirect(`/masuk?next=/e/${slug}`);
  const db = adminClient();
  const { data: e } = await db.from("events").select("id, title, starts_at, ends_at, status, outlets(name, city)")
    .eq("share_slug", slug).maybeSingle();
  // Draft belum boleh terlihat member.
  if (!e || e.status === "draft") redirect("/undangan");
  const { data: inv } = await db.from("event_invitations").select("event_id").eq("event_id", e.id).eq("member_id", member.id).maybeSingle();
  if (inv) redirect(`/undangan/${e.id}`);
  const place = placeLabel(e.outlets as unknown as { name: string; city: string | null } | null);
  const open = e.status === "published" && e.ends_at > new Date().toISOString();

  return (
    <div className="m-wrap flex flex-col gap-5 pt-5 md:pt-8">
      <section className="samsara-card flex flex-col gap-4 p-5 md:p-6">
        <p className="samsara-mono-label text-brass">{["Undangan acara", place].filter(Boolean).join(" · ")}</p>
        <h1 className="font-display text-2xl font-bold tracking-tight md:text-3xl">{e.title}</h1>
        <p className="text-sm text-muted">{fmtEventTime(e.starts_at, e.ends_at)}</p>
        {open ? (
          <form action={joinEventByLink}>
            <input type="hidden" name="slug" value={slug} />
            <button className="btn btn-dark w-full md:w-fit md:px-8">Ikut acara ini</button>
          </form>
        ) : (
          <p role="status" className="text-sm font-medium text-clay">Acara ini sudah tidak menerima peserta baru.</p>
        )}
      </section>
      <Link href="/undangan" className="text-link self-start !min-h-0">Lihat semua undangan</Link>
    </div>
  );
}
