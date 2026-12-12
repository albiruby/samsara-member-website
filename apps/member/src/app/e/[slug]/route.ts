import { NextResponse, type NextRequest } from "next/server";
import { currentMember } from "@/lib/member";
import { adminClient } from "@/lib/supabase/admin";

// Link event yang dibagikan superadmin. Member yang membukanya (setelah login)
// ikut masuk daftar undangan, lalu diarahkan ke halaman RSVP.
export async function GET(request: NextRequest, { params }: RouteContext<"/e/[slug]">) {
  const { slug } = await params;
  const to = (path: string) => NextResponse.redirect(new URL(path, request.url));
  if (!/^[A-Za-z0-9]{6,32}$/.test(slug)) return to("/undangan");
  const member = await currentMember();
  if (!member) return to(`/masuk?next=/e/${slug}`);
  const db = adminClient();
  const { data: e } = await db.from("events").select("id").eq("share_slug", slug).maybeSingle();
  if (!e) return to("/undangan");
  const { data: joined } = await db.rpc("event_join_by_link", { p_event: e.id, p_member: member.id });
  return to(joined ? `/undangan/${e.id}` : "/undangan");
}
