"use client";

import { useEffect } from "react";

// Data member gagal dimuat (mis. database sesaat tidak terjangkau). Tanpa ini, daftar kosong
// terbaca sebagai "paket kamu hilang".
export default function MemberError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="m-wrap flex flex-col gap-4 pt-5 md:pt-8">
      <div role="alert" className="samsara-card flex flex-col gap-3 p-5">
        <h1 className="font-display text-xl font-bold">Data belum bisa dimuat</h1>
        <p className="text-sm leading-relaxed text-muted">Paket dan riwayatmu tetap tersimpan. Periksa koneksi, lalu coba lagi.</p>
        <button type="button" className="btn btn-dark w-full md:w-fit md:px-8" onClick={() => retry()}>Coba lagi</button>
      </div>
    </div>
  );
}
