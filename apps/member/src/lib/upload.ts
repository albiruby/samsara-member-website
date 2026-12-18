import "server-only";
import { randomUUID } from "node:crypto";
import { adminClient } from "@/lib/supabase/admin";

const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

// Unggah gambar dari form. Mengembalikan path, null (tidak ada file), atau pesan error.
export async function uploadImage(bucket: "media" | "feedback-photos" | "profile-photos", prefix: string, file: FormDataEntryValue | null, maxMb: number):
  Promise<{ path: string } | { error: string } | null> {
  if (!(file instanceof File) || file.size === 0) return null;
  const ext = TYPES[file.type];
  if (!ext) return { error: "Gambar harus JPG, PNG, atau WEBP." };
  if (file.size > maxMb * 1024 * 1024) return { error: `Gambar maksimal ${maxMb} MB.` };
  const path = `${prefix}/${randomUUID()}.${ext}`;
  const { error } = await adminClient().storage.from(bucket).upload(path, file, {
    contentType: file.type,
    // Nama file acak dan tidak pernah ditimpa, jadi gambar publik aman disimpan browser selama setahun.
    ...(bucket === "media" ? { cacheControl: "31536000" } : {}),
  });
  if (error) { console.error("unggah gambar gagal", error); return { error: "Gambar belum terunggah. Coba lagi." }; }
  return { path };
}

// Foto di bucket privat: tautan sementara (1 jam).
export async function signedUrl(bucket: "feedback-photos" | "profile-photos", path: string | null | undefined, seconds = 3600) {
  if (!path) return null;
  const { data } = await adminClient().storage.from(bucket).createSignedUrl(path, seconds);
  return data?.signedUrl ?? null;
}

export const mediaUrl = (path: string | null | undefined) =>
  path ? adminClient().storage.from("media").getPublicUrl(path).data.publicUrl : null;
