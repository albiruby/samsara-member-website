"use server";

import { revalidatePath } from "next/cache";
import type { FormResult } from "@/components/action-form";
import { fromWibInput } from "@/lib/dates";
import { purgeError } from "@/lib/purge";
import { audit, requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { readTarget } from "@/lib/target";
import { uploadImage } from "@/lib/upload";

// Buat / ubah pengumuman. "Kirim sekarang" langsung masuk inbox member target;
// "Jadwalkan" diterbitkan cron tiap 5 menit; "Draf" disimpan saja.
export async function saveAnnouncement(_: FormResult, form: FormData): Promise<FormResult> {
  const staff = await requireStaff(["superadmin"]);
  const id = String(form.get("id") ?? "");
  const title = String(form.get("title") ?? "").trim();
  const body = String(form.get("body") ?? "").trim();
  const when = String(form.get("when") ?? "draft");
  if (title.length < 3 || title.length > 100) return { error: "Judul 3–100 huruf." };
  if (body.length < 3 || body.length > 2000) return { error: "Isi pengumuman 3–2000 huruf." };
  const target = await readTarget(form);
  if (typeof target === "string") return { error: target };

  let publishAt: string | null = null;
  if (when === "schedule") {
    publishAt = fromWibInput(String(form.get("publish_at") ?? ""));
    if (!publishAt || Date.parse(publishAt) < Date.now() + 60_000) return { error: "Pilih waktu terbit yang akan datang." };
  }
  const image = await uploadImage("media", "announcements", form.get("image"), 2);
  if (image && "error" in image) return { error: image.error };
  const row: Record<string, unknown> = {
    title, body, target, send_push: form.get("send_push") === "on",
    status: when === "schedule" ? "scheduled" : "draft", publish_at: publishAt,
  };
  if (image) row.image_path = image.path;
  else if (form.get("remove_image") === "on") row.image_path = null;

  const db = adminClient();
  let annId = id;
  let before: Record<string, unknown> | null = null;
  if (id) {
    const { data: cur } = await db.from("announcements").select("status, title, body, target, send_push, publish_at").eq("id", id).maybeSingle();
    if (!cur || !["draft", "scheduled"].includes(cur.status)) return { error: "Pengumuman yang sudah terbit tidak bisa diubah. Tarik lalu buat baru." };
    before = cur;
    await db.from("announcements").update(row).eq("id", id);
  } else {
    const { data, error } = await db.from("announcements").insert({ ...row, created_by: staff.id }).select("id").single();
    if (error || !data) { console.error("simpan pengumuman gagal", error); return { error: "Pengumuman belum tersimpan." }; }
    annId = data.id;
  }
  await audit(staff, id ? "announcement.update" : "announcement.create", "announcements", annId, row, before);

  let message = when === "schedule" ? "Pengumuman dijadwalkan." : "Draf tersimpan.";
  if (when === "now") {
    const { data: n, error } = await db.rpc("publish_announcement", { p_id: annId });
    if (error) { console.error("terbit gagal", error); return { error: "Pengumuman tersimpan sebagai draf, tapi belum terkirim. Coba kirim lagi." }; }
    await audit(staff, "announcement.publish", "announcements", annId, { recipients: n });
    message = `Terkirim ke inbox ${n ?? 0} member.`;
  }
  revalidatePath("/admin/pengumuman");
  return { ok: Date.now(), message };
}

// Kirim draf / jadwal sekarang juga.
export async function publishNow(form: FormData) {
  const staff = await requireStaff(["superadmin"]);
  const id = String(form.get("id") ?? "");
  const { data: n } = await adminClient().rpc("publish_announcement", { p_id: id });
  await audit(staff, "announcement.publish", "announcements", id, { recipients: n });
  revalidatePath("/admin/pengumuman");
}

// Tarik: hilang dari inbox member (termasuk yang belum dibaca).
export async function withdrawAnnouncement(form: FormData) {
  const staff = await requireStaff(["superadmin"]);
  const id = String(form.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(id)) return;
  const db = adminClient();
  const { data: before } = await db.from("announcements").select("status").eq("id", id).maybeSingle();
  await db.from("announcements").update({ status: "withdrawn" }).eq("id", id);
  await db.from("notifications").delete().eq("source_type", "announcement").eq("source_id", id);
  await audit(staff, "announcement.withdraw", "announcements", id, { status: "withdrawn" }, before);
  revalidatePath("/admin/pengumuman");
}

// Hapus permanen banyak pengumuman sekaligus (mode pilih ala WhatsApp).
// Item yang gagal (mis. sedang dipakai) dilewati dan dilaporkan, sisanya tetap dihapus.
export async function deleteAnnouncements(ids: string[]): Promise<{ ok?: number; error?: string; message?: string }> {
  const staff = await requireStaff(["superadmin"]);
  const clean = [...new Set(ids)].filter((id) => /^[0-9a-f-]{36}$/.test(id));
  if (!clean.length) return { error: "Tidak ada pengumuman yang dipilih." };

  const db = adminClient();
  const { data } = await db.from("announcements").select("id, title, image_path").in("id", clean);
  const rows = data ?? [];
  if (!rows.length) return { error: "Pengumuman tidak ditemukan." };

  let done = 0;
  const failed: string[] = [];
  const images: string[] = [];
  let firstError: string | null = null;
  for (const a of rows) {
    const { error } = await db.rpc("purge_announcement", { p_id: a.id });
    const msg = purgeError(error, "Pengumuman belum bisa dihapus.");
    if (msg) {
      failed.push(a.title);
      firstError ??= msg;
      continue;
    }
    done++;
    if (a.image_path) images.push(a.image_path);
    await audit(staff, "announcement.purge", "announcements", a.id, { title: a.title, bulk: true });
  }
  if (images.length) await db.storage.from("media").remove(images);
  revalidatePath("/admin/pengumuman");

  if (!done) return { error: firstError ?? "Pengumuman terpilih belum bisa dihapus." };
  if (failed.length) {
    const names = failed.slice(0, 3).join(", ");
    return { ok: done, message: `${done} pengumuman dihapus. ${failed.length} dilewati (${names}${failed.length > 3 ? ", ..." : ""}): ${firstError}` };
  }
  return { ok: done, message: `${done} pengumuman dihapus permanen.` };
}

// Hapus permanen untuk semua status. Salinan di inbox member ikut dibuang;
// audit_logs tetap tersimpan karena tidak punya foreign key ke announcements.
export async function deleteAnnouncement(_: FormResult, form: FormData): Promise<FormResult> {
  const staff = await requireStaff(["superadmin"]);
  const id = String(form.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(id)) return { error: "Pengumuman tidak ditemukan." };
  const db = adminClient();
  const { data: a } = await db.from("announcements").select("id, title, image_path").eq("id", id).maybeSingle();
  if (!a) return { error: "Pengumuman tidak ditemukan." };
  const { error } = await db.rpc("purge_announcement", { p_id: a.id });
  const msg = purgeError(error, "Pengumuman belum bisa dihapus. Coba lagi.");
  if (msg) return { error: msg };

  if (a.image_path) await db.storage.from("media").remove([a.image_path]);
  await audit(staff, "announcement.purge", "announcements", a.id, { title: a.title });
  revalidatePath("/admin/pengumuman");
  return { ok: Date.now(), message: "Pengumuman dihapus permanen." };
}
