import Link from "next/link";

export default function PaketNotFound() {
  return (
    <div className="wrap flex max-w-[640px] flex-col gap-4 py-16">
      <p className="label label-accent">Paket</p>
      <h1 className="page-title">Paket tidak ditemukan</h1>
      <p className="lead">Paket ini tidak ada atau bukan milik akun kamu.</p>
      <Link href="/beranda" className="btn btn-dark self-start">Kembali ke beranda</Link>
    </div>
  );
}
