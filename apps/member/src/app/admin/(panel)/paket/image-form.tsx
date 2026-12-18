"use client";

import { useRef, useState } from "react";
import { ActionForm } from "@/components/action-form";
import { ImageCropper } from "@/components/image-cropper";
import { setPackageImage } from "./actions";

const TYPES = ["image/jpeg", "image/png", "image/webp"];
const RAW_MAX_MB = 25; // gambar asli boleh besar; hasil potong selalu kecil

// Gambar paket untuk draft ini. Dipilih, dipotong ke rasio 3:2 (1200 × 800 px), lalu disimpan langsung
// (terpisah dari "Simpan draft"); tampil ke member setelah paket terbit.
export function PackageImageForm({ versionId, current }: { versionId: string; current: string | null }) {
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [pickedRaw, setPickedRaw] = useState<{ url: string; base: string | null } | null>(null);
  // Pratinjau pilihan hilang sendiri begitu gambar tersimpan (gambar saat ini dari server berganti).
  const picked = pickedRaw && pickedRaw.base === current ? pickedRaw.url : null;
  const [problem, setProblem] = useState<string | null>(null);
  const submitInput = useRef<HTMLInputElement>(null);

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // supaya memilih gambar yang sama lagi tetap memicu
    if (!file) return;
    if (!TYPES.includes(file.type)) return setProblem("Gambar harus JPG, PNG, atau WEBP.");
    if (file.size > RAW_MAX_MB * 1024 * 1024) return setProblem(`Gambar terlalu besar (maksimal ${RAW_MAX_MB} MB).`);
    setProblem(null);
    setCropSrc(URL.createObjectURL(file));
  };
  const closeCrop = () => { if (cropSrc) URL.revokeObjectURL(cropSrc); setCropSrc(null); };
  const onCropped = (blob: Blob) => {
    const dt = new DataTransfer();
    dt.items.add(new File([blob], "paket.jpg", { type: "image/jpeg" }));
    if (submitInput.current) submitInput.current.files = dt.files;
    if (pickedRaw) URL.revokeObjectURL(pickedRaw.url);
    setPickedRaw({ url: URL.createObjectURL(blob), base: current });
    closeCrop();
  };
  const discard = () => {
    if (pickedRaw) URL.revokeObjectURL(pickedRaw.url);
    if (submitInput.current) submitInput.current.value = "";
    setPickedRaw(null);
  };

  const [removeBase, setRemoveBase] = useState<string | null | undefined>(undefined);
  // Tanda hapus hilang sendiri begitu gambar berganti di server (sudah terhapus).
  const removing = !picked && !!current && removeBase === current;
  const shown = picked ?? current;
  const onX = () => (picked ? discard() : setRemoveBase(current));
  const submitLabel = removing ? "Hapus gambar" : "Simpan gambar";

  return (
    <section className="flex flex-col gap-3 border border-outline-variant bg-white p-5" aria-labelledby="gambar">
      <h2 id="gambar" className="section-title">Gambar paket</h2>
      <p className="text-sm text-on-surface-variant">
        Ideal: rasio <b>3:2 (landscape)</b>, ukuran <b>1200 × 800 px</b> (minimal 900 × 600 px). Setelah memilih gambar, atur bagian yang mau ditampilkan lewat pemotong. JPG, PNG, atau WEBP.
      </p>
      {shown && (
        <div className="relative w-full max-w-sm">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={shown} alt={picked ? "Pratinjau gambar yang akan disimpan" : "Gambar paket saat ini"}
            className={`aspect-[3/2] w-full object-cover transition-opacity ${removing ? "opacity-30 grayscale" : ""}`} />
          {picked && <span className="absolute left-2 top-2 bg-charcoal px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-white">Belum disimpan</span>}
          {removing ? (
            <div className="absolute inset-0 grid place-content-center justify-items-center gap-2 text-center">
              <span className="bg-charcoal px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-white">Akan dihapus</span>
              <button type="button" className="text-link !min-h-11 bg-white/90 px-3" onClick={() => setRemoveBase(undefined)}>Batal hapus</button>
            </div>
          ) : (
            <button type="button" onClick={onX} aria-label={picked ? "Batalkan gambar pilihan" : "Hapus gambar paket"}
              className="absolute right-2 top-2 grid size-11 place-items-center rounded-full bg-charcoal/85 text-white shadow hover:bg-charcoal focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          )}
        </div>
      )}
      <ActionForm action={setPackageImage} submit={submitLabel} className="flex flex-col gap-3">
        <input type="hidden" name="versionId" value={versionId} />
        {removing && <input type="hidden" name="remove" value="on" />}
        <input ref={submitInput} name="image" type="file" tabIndex={-1} aria-hidden="true" className="hidden" />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <input id="package-image-pick" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { setRemoveBase(undefined); onPick(e); }} className="peer sr-only" />
          <label htmlFor="package-image-pick" className="btn btn-outline !w-auto cursor-pointer px-6 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary">
            {shown ? "Ganti gambar" : "Pilih gambar"}
          </label>
        </div>
      </ActionForm>
      {problem && <p role="alert" className="alert">{problem}</p>}
      {cropSrc && (
        <ImageCropper src={cropSrc} aspect={3 / 2} outW={1200} title="Atur gambar paket"
          hint="Geser gambar ke bagian yang mau ditampilkan. Cubit atau pakai slider untuk memperbesar."
          onCancel={closeCrop} onDone={onCropped} />
      )}
    </section>
  );
}
