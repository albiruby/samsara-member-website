import type { Metadata } from "next";
import Link from "next/link";
import { PHOTOS } from "@/components/ambience";
import { MAX_OUTLET_PHOTOS, outletPhotoSets, type HeroPhoto } from "@/lib/outlet-photos";
import { requireStaff } from "@/lib/staff";
import { DeletePhoto } from "./delete-photo";
import { PhotoPreview } from "./photo-preview";
import { PhotoUploader } from "./photo-uploader";
import { StarterSeed } from "./starter-seed";

export const metadata: Metadata = { title: "Foto · Admin Samsara", robots: { index: false } };
export const instant = false;

const SHOWN = ["active", "coming_soon"];
const STATUS_LABEL: Record<string, string> = { active: "Aktif", coming_soon: "Segera hadir", inactive: "Nonaktif" };

// Satu sumber foto: foto suasana per outlet. Dipakai bergantian di banner beranda member dan di halaman masuk/aktivasi.
export default async function FotoPage({ searchParams }: PageProps<"/admin/foto">) {
  await requireStaff(["superadmin"]);
  const sets = await outletPhotoSets();
  const wanted = (await searchParams).outlet;
  const current = sets.find((o) => o.id === wanted) ?? sets[0];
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
          Foto awal tiap outlet sudah terisi dan bisa dihapus atau diganti.
        </p>
      </header>

      {sets.some((o) => !o.starterDone) && <StarterSeed />}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,440px)]">
        <div className="flex flex-col gap-6">
          <nav aria-label="Pilih outlet" className="flex flex-wrap gap-2">
            {sets.map((o) => (
              <Link key={o.id} href={`/admin/foto?outlet=${o.id}`} aria-current={o.id === current?.id ? "page" : undefined}
                className="label border border-outline-variant px-4 py-2.5 aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-white">
                {o.name} · {o.uploaded.length}
              </Link>
            ))}
          </nav>
          {sets.filter((o) => o.id === current?.id).map((o) => (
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
                    <li key={p.path} className="relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.url} alt={`Foto ${i + 1} ${o.name}`} loading="lazy" className="aspect-[4/3] w-full rounded-xl object-cover" />
                      <DeletePhoto outletId={o.id} path={p.path} label={`foto ${i + 1} ${o.name}`} />
                    </li>
                  ))}
                </ul>
              ) : o.fallback.length > 0 ? (
                <div className="flex flex-col gap-2">
                  <p className="text-sm text-on-surface-variant">Belum ada foto. Banner beranda memakai {o.fallback.length} foto bawaan ini, dan halaman masuk tidak memakai foto outlet ini. Unggah foto untuk menggantinya.</p>
                  <ul className="grid grid-cols-5 gap-2" aria-label={`Foto bawaan ${o.name}`}>
                    {o.fallback.map((p, i) => (
                      <li key={p.src}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={p.src} alt={`Foto bawaan ${i + 1} ${o.name}`} loading="lazy" className="aspect-[4/3] w-full rounded-lg object-cover opacity-80" />
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="text-sm text-on-surface-variant">Belum ada foto, dan outlet ini tidak punya foto bawaan.</p>
              )}

              <p className="text-[15px] text-on-surface-variant">Pakai foto lanskap, minimal 1200 px lebar. Foto dikecilkan otomatis saat diunggah.</p>
              <PhotoUploader key={o.id} outletId={o.id} room={MAX_OUTLET_PHOTOS - o.uploaded.length} />
            </section>
          ))}
        </div>

        <PhotoPreview banner={banner} login={login} loginIsDefault={!uploadedOnly.length} />
      </div>
    </div>
  );
}
