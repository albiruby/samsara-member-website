import type { ReactNode } from "react";

// Tautan unduh CSV untuk daftar admin (lihat lib/exports.ts untuk isi dan batas per peran).
// `button` memakai tampilan tombol outline (dengan ikon opsional) seperti di header halaman.
export function ExportLink({ name, label = "Unduh daftar (CSV)", button = false, icon }: { name: string; label?: string; button?: boolean; icon?: ReactNode }) {
  const className = button ? "btn btn-outline !w-auto px-5" : "text-link w-fit text-sm";
  return <a href={`/admin/ekspor/${name}`} className={className}>{icon}{label}</a>;
}
