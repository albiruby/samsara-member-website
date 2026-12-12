import { BLOCK_LABEL, blockSummary, durationLabel, rupiah, type BlockType } from "@/lib/packages";

export type PreviewBlock = { type: BlockType; params: Record<string, unknown>; menuNames: string[] };
export type PreviewData = {
  name: string; description: string | null; terms: string; price_idr: number; duration_days: number | null;
  outlets: string[]; blocks: PreviewBlock[]; image?: string | null;
};

// Paket seperti yang akan dilihat member. Dipakai di pembuat paket (langsung berubah) dan di detail paket.
export function PackagePreview({ p }: { p: PreviewData }) {
  return (
    <article className="flex flex-col bg-white shadow-[0_1px_0_var(--outline-variant)]" aria-label="Pratinjau paket untuk member">
      {p.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.image} alt="" className="aspect-[3/2] w-full object-cover" />
      )}
      <header className="flex flex-col gap-2 bg-charcoal p-5 text-white">
        <p className="label !text-warm-sand">{p.outlets.join(" · ") || "Outlet belum dipilih"}</p>
        <h3 className="text-[26px] font-extrabold uppercase leading-none">{p.name || "Nama paket"}</h3>
        <p className="label !text-white/80">{rupiah(p.price_idr)} · {durationLabel(p.duration_days)}</p>
      </header>
      <div className="flex flex-col gap-4 p-5">
        {p.description && <p className="text-[15px] leading-relaxed text-on-surface-variant">{p.description}</p>}
        {p.blocks.length ? (
          <ul className="lined">
            {p.blocks.map((b, i) => {
              const s = blockSummary(b, b.menuNames);
              return (
                <li key={i} className="flex flex-col gap-1 py-3">
                  <span className="label label-accent">{BLOCK_LABEL[b.type]}</span>
                  <b className="font-bold">{s.title}</b>
                  {s.lines.filter(Boolean).map((l) => <span key={l} className="text-sm text-on-surface-variant">{l}</span>)}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="border border-dashed border-outline-variant p-4 text-sm text-on-surface-variant">Belum ada benefit.</p>
        )}
        {p.terms && (
          <details className="text-sm">
            <summary className="label cursor-pointer">Syarat & ketentuan</summary>
            <p className="mt-2 whitespace-pre-line leading-relaxed text-on-surface-variant">{p.terms}</p>
          </details>
        )}
      </div>
    </article>
  );
}
