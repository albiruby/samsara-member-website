"use client";

import { useEffect } from "react";

// Data panel admin gagal dimuat (mis. database sesaat tidak terjangkau). Tanpa ini, halaman
// bisa tampil kosong atau "tidak ditemukan" padahal datanya ada.
export default function AdminError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div role="alert" className="card flex max-w-xl flex-col items-start gap-3 p-6">
      <h1 className="section-title">Data belum bisa dimuat</h1>
      <p className="text-[15px] text-on-surface-variant">Datanya tetap tersimpan. Periksa koneksi, lalu coba lagi.</p>
      <button type="button" className="btn btn-dark !w-auto px-6" onClick={() => retry()}>Coba lagi</button>
    </div>
  );
}
