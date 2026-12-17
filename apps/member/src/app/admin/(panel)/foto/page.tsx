import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { PHOTOS } from "@/components/ambience";
import { MAX_OUTLET_PHOTOS, outletPhotoSets, type HeroPhoto } from "@/lib/outlet-photos";
import { requireStaff } from "@/lib/staff";
import { adoptDefaultPhotos, removeOutletPhoto } from "./actions";
import { PhotoPreview } from "./photo-preview";
import { PhotoUploader } from "./photo-uploader";

export const metadata: Metadata = { title: "Foto · Admin Samsara", robots: { index: false } };
export const instant = false;

const SHOWN = ["active", "coming_soon"];
const STATUS_LABEL: Record<string, string> = { active: "Aktif", coming_soon: "Segera hadir", inactive: "Nonaktif" };

// Satu sumber foto: foto suasana per outlet. Dipakai bergantian di banner beranda member dan di halaman masuk/aktivasi.
export default async function FotoPage() {
  await requireStaff(["superadmin"]);
  const sets = await outletPhotoSets();
  const shown = sets.filter((o) => SHOWN.includes(o.status));

  // Urutan sama dengan yang dipakai situs: foto pertama tiap outlet, lalu foto kedua, dst.
  const interleave = (lists: HeroPhoto[][]) => {
    const out: HeroPhoto[] = [];
    for (let i = 0; i < MAX_OUTLET_PHOTOS; i++) for (const l of lists) if (l[i]) out.push(l[i]);
    return out;
  };
  const place = (o: { name: string; city: string | null }) => (o.city ? `${o.name} · ${o.city}` : o.name);
  const uploadedOnly = interleave(shown.map((o) => o.uploaded.map((p) => ({ src: p.url, place: place(o) }))));
  const banner = interleave(shown.map((o) => (o.uploaded.length ? o.uploaded.map((p) => ({ src: p.url, place: place(o) })) : o.fallback)));
  const defaults: HeroPhoto[] = Object.values(PHOTOS).map((p) => ({ src: `/ambience/${p.file}-800.webp`, place: p.caption }));
  const login = uploadedOnly.length ? uploadedOnly : defaults;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <p className="label label-accent">Konten</p>
        <h1 className="page-title">Foto</h1>
        <p className="lead max-w-3xl">
          Foto suasana tiap outlet. Foto yang sama tampil bergantian di banner beranda member dan di halaman masuk dan aktivasi.
          Outlet tanpa foto unggahan memakai foto bawaan.
        </p>
      </header>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,440px)]">
        <div className="flex flex-col gap-6">
          {sets.map((o) => (
            <section key={o.id} className="card flex flex-col gap-4 p-5 md:p-6" aria-labelledby={`foto-${o.id}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 id={`foto-${o.id}`} className="section-title">{o.name}{o.city ? ` · ${o.city}` : ""}</h2>
                <p className="text-sm text-on-surface-variant">{STATUS_LABEL[o.status] ?? o.status} · {o.uploaded.length}/{MAX_OUTLET_PHOTOS} foto</p>
              </div>
              {!SHOWN.includes(o.status) && (
                <p role="status" className="text-sm text-on-surface-variant">Outlet nonaktif: fotonya tidak tampil di mana pun.</p>
              )}

              {o.uploaded.length > 0 ? (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {o.uploaded.map((p, i) => (
                    <li key={p.path} className="flex flex-col gap-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.url} alt={`Foto ${i + 1} ${o.name}`} loading="lazy" className="aspect-[4/3] w-full rounded-xl object-cover" />
                      <ActionForm action={removeOutletPhoto} submit="Hapus" pendingLabel="Menghapus..." variant="outline" confirm="Hapus foto ini?" className="flex flex-col gap-2">
                        <input type="hidden" name="id" value={o.id} />
                        <input type="hidden" name="path" value={p.path} />
                      </ActionForm>
                    </li>
                  ))}
                </ul>
              ) : o.fallback.length > 0 ? (
                <div className="flex flex-col gap-2">
                  <p className="text-sm text-on-surface-variant">Belum ada foto unggahan. Banner beranda memakai {o.fallback.length} foto bawaan ini, dan halaman masuk tidak memakai foto outlet ini. Foto bawaan tidak bisa dihapus langsung; salin dulu jadi foto unggahan agar bisa dihapus atau diganti.</p>
                  <ul className="grid grid-cols-5 gap-2" aria-label={`Foto bawaan ${o.name}`}>
                    {o.fallback.map((p, i) => (
                      <li key={p.src}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={p.src} alt={`Foto bawaan ${i + 1} ${o.name}`} loading="lazy" className="aspect-[4/3] w-full rounded-lg object-cover opacity-80" />
                      </li>
                    ))}
                  </ul>
                  <ActionForm action={adoptDefaultPhotos} submit="Salin jadi foto unggahan" pendingLabel="Menyalin..." variant="outline" className="flex flex-col gap-2">
                    <input type="hidden" name="id" value={o.id} />
                  </ActionForm>
                </div>
              ) : (
                <p className="text-sm text-on-surface-variant">Belum ada foto, dan outlet ini tidak punya foto bawaan.</p>
              )}

              <p className="text-[15px] text-on-surface-variant">Pakai foto lanskap, minimal 1200 px lebar. Foto dikecilkan otomatis saat diunggah.</p>
              <PhotoUploader outletId={o.id} room={MAX_OUTLET_PHOTOS - o.uploaded.length} />
            </section>
          ))}
        </div>

        <PhotoPreview banner={banner} login={login} loginIsDefault={!uploadedOnly.length} />
      </div>
    </div>
  );
}
