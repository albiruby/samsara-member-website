// Tautan unduh CSV untuk daftar admin (lihat lib/exports.ts untuk isi dan batas per peran).
export function ExportLink({ name, label = "Unduh daftar (CSV)" }: { name: string; label?: string }) {
  return <a href={`/admin/ekspor/${name}`} className="text-link w-fit text-sm">{label}</a>;
}
