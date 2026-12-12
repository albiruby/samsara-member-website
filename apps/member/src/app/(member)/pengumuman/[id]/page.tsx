import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fmtWib } from "@/lib/dates";
import { requireMember } from "@/lib/member";
import { adminClient } from "@/lib/supabase/admin";
import { mediaUrl } from "@/lib/upload";

export const metadata: Metadata = { title: "Pengumuman · Samsara Membership" };
export const instant = false;

export default async function PengumumanPage({ params }: PageProps<"/pengumuman/[id]">) {
  const m = await requireMember();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = adminClient();
  // Hanya member yang menjadi target (punya baris inbox) yang boleh membuka.
  const { data: inbox } = await db.from("notifications").select("id, created_at")
    .eq("member_id", m.id).eq("source_type", "announcement").eq("source_id", id).maybeSingle();
  if (!inbox) notFound();
  const { data: a } = await db.from("announcements").select("title, body, image_path, status").eq("id", id).maybeSingle();
  if (!a || a.status !== "published") notFound();
  await db.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", inbox.id).is("read_at", null);
  const image = mediaUrl(a.image_path);

  return (
    <article className="wrap flex max-w-[760px] flex-col gap-6 pb-12 pt-6 md:pt-12">
      <Link href="/pengumuman" className="label inline-flex min-h-11 w-fit items-center hover:underline">← Pengumuman</Link>
      <p className="label label-accent">{fmtWib(inbox.created_at)}</p>
      <h1 className="page-title">{a.title}</h1>
      {image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt="" className="max-h-[420px] w-full object-cover" />
      )}
      <p className="whitespace-pre-line text-[17px] leading-relaxed">{a.body}</p>
    </article>
  );
}
