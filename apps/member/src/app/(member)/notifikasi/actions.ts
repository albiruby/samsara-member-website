"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/member";
import { adminClient } from "@/lib/supabase/admin";

// Buka satu notifikasi: tandai dibaca lalu menuju halamannya (kalau ada).
export async function openNotification(form: FormData) {
  const m = await requireMember();
  const id = String(form.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(id)) return;
  const { data } = await adminClient().from("notifications").update({ read_at: new Date().toISOString() })
    .eq("id", id).eq("member_id", m.id).is("read_at", null).select("link_path").maybeSingle();
  const link = data?.link_path ?? "";
  revalidatePath("/", "layout");
  // Hanya path internal. Browser membaca "//host" dan "/\host" sebagai alamat
  // luar, jadi keduanya (dan karakter kontrol) ditolak.
  if (/^\/(?![/\\])[^\s\x00-\x1f]*$/.test(link)) redirect(link);
}

export async function readAll() {
  const m = await requireMember();
  await adminClient().from("notifications").update({ read_at: new Date().toISOString() }).eq("member_id", m.id).is("read_at", null);
  revalidatePath("/", "layout");
}
