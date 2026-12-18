"use client";

import { ActionForm } from "@/components/action-form";
import { setPackageImage } from "./actions";

// Gambar paket untuk draft ini. Disimpan langsung (terpisah dari "Simpan draft"); tampil ke member setelah paket terbit.
export function PackageImageForm({ versionId, current }: { versionId: string; current: string | null }) {
  return (
    <section className="flex flex-col gap-3 border border-outline-variant bg-white p-5" aria-labelledby="gambar">
      <h2 id="gambar" className="section-title">Gambar paket</h2>
      {current && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={current} alt="Gambar paket saat ini" className="aspect-[3/2] w-full max-w-sm object-cover" />
      )}
      <p className="text-sm text-on-surface-variant">
        Ideal: rasio <b>3:2 (landscape)</b>, ukuran <b>1200 × 800 px</b> (minimal 900 × 600 px). Taruh objek utama di tengah karena tepi gambar bisa terpotong. JPG, PNG, atau WEBP, maksimal 2 MB.
      </p>
      <ActionForm action={setPackageImage} submit="Simpan gambar" className="flex flex-col gap-3">
        <input type="hidden" name="versionId" value={versionId} />
        <label className="field"><span className="label">Unggah gambar <span className="normal-case tracking-normal">(JPG, PNG, WEBP · maks 2 MB)</span></span>
          <input name="image" type="file" accept="image/jpeg,image/png,image/webp" className="field-input py-2" /></label>
        {current && <label className="flex items-center gap-3 text-sm"><input type="checkbox" name="remove" className="size-5" /> Hapus gambar</label>}
      </ActionForm>
    </section>
  );
}
