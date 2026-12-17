import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { adminClient } from "@/lib/supabase/admin";
import { mediaUrl } from "@/lib/upload";

export const MAX_OUTLET_PHOTOS = 10;
const IMG = /\.(jpe?g|png|webp)$/i;

// Foto suasana outlet disimpan di bucket publik "media" pada folder outlets/<id>/ (urut waktu unggah).
export async function listOutletPhotos(outletId: string): Promise<{ path: string; url: string }[]> {
  const folder = `outlets/${outletId}`;
  const { data } = await adminClient().storage.from("media")
    .list(folder, { limit: 50, sortBy: { column: "created_at", order: "asc" } });
  return (data ?? []).filter((f) => IMG.test(f.name) && f.name !== STARTER_MARKER).slice(0, MAX_OUTLET_PHOTOS)
    .map((f) => ({ path: `${folder}/${f.name}`, url: mediaUrl(`${folder}/${f.name}`)! }));
}

// Penanda bahwa foto bawaan outlet sudah disalin jadi foto awal (supaya tidak disalin lagi setelah dihapus admin).
// Bucket hanya menerima gambar, jadi penanda berupa file kecil bernama _starter.webp yang disaring dari daftar foto.
export const STARTER_MARKER = "_starter.webp";
export async function hasStarterMarker(outletId: string): Promise<boolean> {
  const { data } = await adminClient().storage.from("media").list(`outlets/${outletId}`, { limit: 100, search: STARTER_MARKER });
  return !!data?.some((f) => f.name === STARTER_MARKER);
}

export type HeroPhoto = { src: string; place: string };

export const LOGIN_PHOTOS_TAG = "login-photos";

// Foto halaman masuk & aktivasi: semua foto unggahan outlet aktif, bergantian antar outlet (sama seperti banner
// beranda tetapi tanpa foto bawaan). Kosong = halaman memakai tiga foto bawaan di public/ambience.
// Di-cache supaya halaman publik tidak menunggu database; unggah/hapus foto menghapus cache lewat LOGIN_PHOTOS_TAG.
export async function loginPhotos(): Promise<HeroPhoto[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(LOGIN_PHOTOS_TAG);
  const { data } = await adminClient().from("outlets").select("id, name, city").in("status", ["active", "coming_soon"]).order("name");
  const outlets = [...(data ?? [])].sort((a, b) => rank(a.name) - rank(b.name));
  const lists = await Promise.all(outlets.map(async (o) => {
    const place = o.city ? `${o.name} · ${o.city}` : o.name;
    return (await listOutletPhotos(o.id)).map((p) => ({ src: p.url, place }));
  }));
  const out: HeroPhoto[] = [];
  for (let i = 0; i < MAX_OUTLET_PHOTOS; i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
}

// Data halaman admin Foto: per outlet, foto unggahan dan foto bawaan yang dipakai selama belum ada unggahan.
export type OutletPhotoSet = {
  id: string; name: string; city: string | null; status: string; starterDone: boolean;
  uploaded: { path: string; url: string }[]; fallback: HeroPhoto[];
};
export async function outletPhotoSets(): Promise<OutletPhotoSet[]> {
  const { data } = await adminClient().from("outlets").select("id, name, city, status").order("name");
  const outlets = [...(data ?? [])].sort((a, b) => rank(a.name) - rank(b.name));
  return Promise.all(outlets.map(async (o) => ({ ...o, starterDone: await hasStarterMarker(o.id), uploaded: await listOutletPhotos(o.id), fallback: DEFAULT_PHOTOS[o.name] ?? [] })));
}

// Foto bawaan (5 per outlet) untuk outlet yang belum mengunggah foto. Grove dan Outpace sementara meminjam
// foto Samsara dan Svarga, jadi keterangannya menyebut lokasi asli foto.
const SAMSARA = "Samsara · Bogor";
const SVARGA = "Svarga · Sukabumi";
const five = (prefix: string, place: string) => [1, 2, 3, 4, 5].map((n) => ({ src: `/hero/${prefix}-${n}.webp`, place }));
const DEFAULT_PHOTOS: Record<string, HeroPhoto[]> = {
  Samsara: [{ src: "/ambience/lounge-1600.webp", place: SAMSARA }, ...five("samsara", SAMSARA).slice(1)],
  Svarga: five("svarga", SVARGA),
  Grove: five("grove", SAMSARA),
  Outpace: five("outpace", SVARGA),
};
export const defaultPhotosFor = (name: string): HeroPhoto[] => DEFAULT_PHOTOS[name] ?? [];
const ORDER = ["Samsara", "Svarga", "Grove", "Outpace"];
const rank = (name: string) => (ORDER.indexOf(name) + 1) || ORDER.length + 1;

// Foto beranda: bergantian antar outlet (foto pertama tiap outlet, lalu foto kedua, dst). Foto unggahan admin
// menggantikan foto bawaan outlet tersebut.
export async function heroPhotos(): Promise<HeroPhoto[]> {
  const { data } = await adminClient().from("outlets").select("id, name, city").in("status", ["active", "coming_soon"]).order("name");
  const outlets = [...(data ?? [])].sort((a, b) => rank(a.name) - rank(b.name));
  const lists = await Promise.all(outlets.map(async (o) => {
    const uploaded = await listOutletPhotos(o.id);
    if (!uploaded.length) return DEFAULT_PHOTOS[o.name] ?? [];
    const place = o.city ? `${o.name} · ${o.city}` : o.name;
    return uploaded.map((p) => ({ src: p.url, place }));
  }));
  const out: HeroPhoto[] = [];
  for (let i = 0; i < MAX_OUTLET_PHOTOS; i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
}
