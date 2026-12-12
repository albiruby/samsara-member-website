import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { mediaUrl } from "@/lib/upload";

export const MAX_OUTLET_PHOTOS = 10;
const IMG = /\.(jpe?g|png|webp)$/i;

// Foto suasana outlet disimpan di bucket publik "media" pada folder outlets/<id>/ (urut waktu unggah).
export async function listOutletPhotos(outletId: string): Promise<{ path: string; url: string }[]> {
  const folder = `outlets/${outletId}`;
  const { data } = await adminClient().storage.from("media")
    .list(folder, { limit: 50, sortBy: { column: "created_at", order: "asc" } });
  return (data ?? []).filter((f) => IMG.test(f.name)).slice(0, MAX_OUTLET_PHOTOS)
    .map((f) => ({ path: `${folder}/${f.name}`, url: mediaUrl(`${folder}/${f.name}`)! }));
}

export type HeroPhoto = { src: string; place: string };

// Foto beranda: bergantian antar outlet aktif (outlet pertama, kedua, ... lalu ulang). Outlet tanpa foto dilewati.
export async function heroPhotos(): Promise<HeroPhoto[]> {
  const { data } = await adminClient().from("outlets").select("id, name, city").eq("status", "active").order("name");
  const lists = await Promise.all((data ?? []).map(async (o) => {
    const place = o.city ? `${o.name} · ${o.city}` : o.name;
    return (await listOutletPhotos(o.id)).map((p) => ({ src: p.url, place }));
  }));
  const out: HeroPhoto[] = [];
  for (let i = 0; i < MAX_OUTLET_PHOTOS; i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
}
