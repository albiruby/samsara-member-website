"use server";

import { redirect } from "next/navigation";
import { currentMember } from "@/lib/member";
import { adminClient } from "@/lib/supabase/admin";

// Member menekan "Ikut acara ini" di halaman link event: baru di sini ia masuk daftar undangan.
// Membuka link saja (GET) tidak mengubah data.
export async function joinEventByLink(form: FormData) {
  const slug = String(form.get("slug") ?? "");
  if (!/^[A-Za-z0-9]{6,32}$/.test(slug)) redirect("/undangan");
  const member = await currentMember();
  if (!member) redirect(`/masuk?next=/e/${slug}`);
  const db = adminClient();
  const { data: e } = await db.from("events").select("id").eq("share_slug", slug).maybeSingle();
  if (!e) redirect("/undangan");
  const { data: joined, error } = await db.rpc("event_join_by_link", { p_event: e.id, p_member: member.id });
  if (error) throw new Error("Gagal bergabung ke acara", { cause: error });
  redirect(joined ? `/undangan/${e.id}` : "/undangan");
}
