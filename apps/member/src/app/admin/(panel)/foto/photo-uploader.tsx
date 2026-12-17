"use client";

import { useRef, useState } from "react";
import { ActionForm } from "@/components/action-form";
import { addOutletPhotos } from "./actions";

const MAX_SIDE = 1600;

// Foto kamera bisa 5 MB+; kecilkan di browser (sisi terpanjang 1600 px, JPEG) supaya lolos batas 2 MB.
async function shrink(file: File): Promise<File> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.85));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch { return file; }
}

export function PhotoUploader({ outletId, room }: { outletId: string; room: number }) {
  const input = useRef<HTMLInputElement>(null);
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  const onPick = async (files: FileList | null) => {
    if (!files?.length || !input.current) return;
    setBusy(true);
    const list = await Promise.all([...files].slice(0, room).map(shrink));
    const dt = new DataTransfer();
    list.forEach((f) => dt.items.add(f));
    input.current.files = dt.files;
    setInfo(`${list.length} foto siap diunggah${files.length > room ? ` (${files.length - room} dilewati, sisa slot ${room})` : ""}.`);
    setBusy(false);
  };

  if (room <= 0) return <p className="text-sm text-on-surface-variant">Slot penuh. Hapus salah satu foto untuk menambah yang baru.</p>;
  return (
    <ActionForm action={addOutletPhotos} submit="Unggah foto" pendingLabel="Mengunggah..." className="flex flex-col gap-3">
      <input type="hidden" name="id" value={outletId} />
      <label className="field">
        <span className="label">Tambah foto (sisa {room} slot)</span>
        <input ref={input} name="photos" type="file" multiple accept="image/jpeg,image/png,image/webp" className="field-input py-2" onChange={(e) => onPick(e.target.files)} disabled={busy} />
      </label>
      {info && <p className="text-sm text-on-surface-variant">{busy ? "Memproses foto..." : info}</p>}
    </ActionForm>
  );
}
