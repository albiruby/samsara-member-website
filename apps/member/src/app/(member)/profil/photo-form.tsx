"use client";

import { useRef, useState } from "react";
import { ActionForm } from "@/components/action-form";
import { removePhoto, savePhoto } from "./actions";

const MAX = 640;

// Foto dari kamera HP bisa 5 MB+; kecilkan dulu di HP supaya cepat terunggah.
async function shrink(file: File): Promise<File> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    return blob ? new File([blob], "foto.jpg", { type: "image/jpeg" }) : file;
  } catch { return file; }
}

export function PhotoForm({ hasPhoto }: { hasPhoto: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState<string | null>(null);

  const onPick = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f || !input.current) return;
    const small = await shrink(f);
    const dt = new DataTransfer();
    dt.items.add(small);
    input.current.files = dt.files;
    setName(`${small.name} · ${Math.round(small.size / 1024)} KB`);
  };

  return (
    <div className="flex flex-col gap-3">
      <ActionForm action={savePhoto} submit="Simpan foto" className="flex flex-col gap-3">
        <label className="field">
          <span className="label">Foto profil <span className="normal-case tracking-normal">(opsional)</span></span>
          <input ref={input} name="photo" type="file" accept="image/jpeg,image/png,image/webp" className="field-input" onChange={(e) => onPick(e.target.files)} />
        </label>
        {name && <p className="text-sm text-on-surface-variant">{name}</p>}
      </ActionForm>
      {hasPhoto && (
        <ActionForm action={removePhoto} submit="Hapus foto" pendingLabel="Menghapus..." variant="outline" confirm="Hapus foto profil?" />
      )}
    </div>
  );
}
