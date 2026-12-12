"use client";

import { useActionState, useRef, useState } from "react";
import type { FormResult } from "@/components/action-form";
import { Avatar } from "@/components/avatar";
import { removePhoto, savePhoto } from "./actions";
import { PhotoCropper } from "./photo-cropper";

const TYPES = ["image/jpeg", "image/png", "image/webp"];
const RAW_MAX_MB = 25; // foto kamera besar tidak apa-apa; hasil potong selalu kecil

type Picked = { url: string; savedOk: number | undefined };

export function PhotoForm({ name, photoUrl }: { name: string; photoUrl: string | null }) {
  const [saved, save, saving] = useActionState<FormResult, FormData>(savePhoto, {});
  const [removed, remove, removing] = useActionState<FormResult, FormData>(removePhoto, {});
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const submitInput = useRef<HTMLInputElement>(null);

  // Pratinjau hilang sendiri setelah foto berhasil disimpan (state.ok berganti).
  const preview = picked && saved.ok === picked.savedOk ? picked : null;
  const hasPhoto = !!photoUrl && removed.message !== "Foto dihapus.";

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // supaya memilih foto yang sama lagi tetap memicu
    if (!file) return;
    if (!TYPES.includes(file.type)) return setProblem("Foto harus JPG, PNG, atau WEBP.");
    if (file.size > RAW_MAX_MB * 1024 * 1024) return setProblem(`Foto terlalu besar (maksimal ${RAW_MAX_MB} MB).`);
    setProblem(null);
    setCropSrc(URL.createObjectURL(file));
  };

  const closeCrop = () => { if (cropSrc) URL.revokeObjectURL(cropSrc); setCropSrc(null); };

  const onCropped = (blob: Blob) => {
    const dt = new DataTransfer();
    dt.items.add(new File([blob], "foto.jpg", { type: "image/jpeg" }));
    if (submitInput.current) submitInput.current.files = dt.files;
    if (picked) URL.revokeObjectURL(picked.url);
    setPicked({ url: URL.createObjectURL(blob), savedOk: saved.ok });
    closeCrop();
  };

  const discard = () => {
    if (picked) URL.revokeObjectURL(picked.url);
    if (submitInput.current) submitInput.current.value = "";
    setPicked(null);
  };

  return (
    <div className="flex flex-col gap-4">
      <span className="label">Foto profil <span className="normal-case tracking-normal">(opsional)</span></span>

      <form action={save} className="flex items-center gap-5">
        <input ref={submitInput} name="photo" type="file" tabIndex={-1} aria-hidden="true" className="hidden" />
        <div className="relative shrink-0">
          <Avatar name={name} url={preview?.url ?? (hasPhoto ? photoUrl : null)} size={96} />
          {preview && <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap bg-charcoal px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-white">Pratinjau</span>}
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          {preview ? (
            <>
              <p className="text-sm text-on-surface-variant">Foto belum tersimpan. Simpan agar tampil di kartu member.</p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <button className="btn btn-dark !w-auto px-6" disabled={saving}>{saving ? "Menyimpan..." : "Simpan foto"}</button>
                <button type="button" className="text-link !min-h-11" onClick={discard} disabled={saving}>Batal</button>
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <input id="photo-pick" type="file" accept="image/jpeg,image/png,image/webp" onChange={onPick} className="peer sr-only" />
                <label htmlFor="photo-pick" className="btn btn-outline !w-auto cursor-pointer px-6 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary">
                  {hasPhoto ? "Ganti foto" : "Pilih foto"}
                </label>
                {hasPhoto && !confirmRemove && (
                  <button type="button" className="text-link !min-h-11" onClick={() => setConfirmRemove(true)}>Hapus foto</button>
                )}
              </div>
              <p className="text-sm text-on-surface-variant">JPG, PNG, atau WEBP. Kamu bisa memotong dan memperbesar sebelum menyimpan.</p>
            </>
          )}
        </div>
      </form>

      {confirmRemove && hasPhoto && !preview && (
        <form action={remove} onSubmit={() => setConfirmRemove(false)} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-surface-low p-4">
          <p className="min-w-0 flex-1 basis-48 text-[15px]">Hapus foto profil? Kartu member akan menampilkan inisial.</p>
          <button className="btn btn-dark !w-auto px-5" disabled={removing}>{removing ? "Menghapus..." : "Ya, hapus"}</button>
          <button type="button" className="text-link !min-h-11" onClick={() => setConfirmRemove(false)}>Batal</button>
        </form>
      )}

      {problem && <p role="alert" className="alert">{problem}</p>}
      {saved.error && <p role="alert" className="alert">{saved.error}</p>}
      {removed.error && <p role="alert" className="alert">{removed.error}</p>}
      {!preview && saved.message && <p role="status" className="border-l-2 border-[#2f5a34] bg-white px-4 py-3 text-sm font-semibold">{saved.message}</p>}
      {removed.message && <p role="status" className="border-l-2 border-[#2f5a34] bg-white px-4 py-3 text-sm font-semibold">{removed.message}</p>}

      {cropSrc && <PhotoCropper src={cropSrc} onCancel={closeCrop} onDone={onCropped} />}
    </div>
  );
}
