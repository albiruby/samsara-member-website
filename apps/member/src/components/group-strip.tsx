// Pengenal Samsara Group di halaman masuk: foto outlet dan logo, supaya halaman tidak terasa kosong.
const OUTLETS = [
  { src: "/assets/strip-samsara-bar.webp", name: "Samsara", place: "Bogor" },
  { src: "/assets/outlet-svarga.webp", name: "Svarga", place: "Sukabumi" },
] as const;

const LOGOS = [
  { src: "/assets/samsara-black.webp", alt: "Samsara", w: 600, h: 163 },
  { src: "/assets/svarga-black.webp", alt: "Svarga", w: 360, h: 98 },
  { src: "/assets/grove-black.webp", alt: "Grove", w: 360, h: 112 },
  { src: "/assets/outpace-black.webp", alt: "Outpace", w: 360, h: 132 },
] as const;

export function GroupStrip() {
  return (
    <section aria-labelledby="group" className="flex flex-col gap-4 border-t border-outline-variant pt-6">
      <h2 id="group" className="label label-accent">Satu kartu untuk Samsara Group</h2>
      <ul className="grid grid-cols-2 gap-3">
        {OUTLETS.map((o) => (
          <li key={o.name}>
            <figure className="flex flex-col gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={o.src} alt="" width={900} height={600} loading="lazy" decoding="async" className="aspect-[3/2] w-full object-cover" />
              <figcaption className="label">{o.name} · {o.place}</figcaption>
            </figure>
          </li>
        ))}
      </ul>
      <ul className="flex flex-wrap items-center gap-x-6 gap-y-3 opacity-80" aria-label="Outlet Samsara Group">
        {LOGOS.map((l) => (
          <li key={l.alt}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={l.src} alt={l.alt} width={l.w} height={l.h} loading="lazy" decoding="async" className="h-5 w-auto" />
          </li>
        ))}
      </ul>
    </section>
  );
}
