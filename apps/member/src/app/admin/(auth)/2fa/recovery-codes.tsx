"use client";

import { useState } from "react";

// Kode pemulihan hanya tampil sekali. Tombol salin/unduh membantu pemilik
// akun menyimpannya di password manager atau mencetaknya.
export function RecoveryCodes({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);
  const plain = codes.join("\n");

  async function copy() {
    try {
      await navigator.clipboard.writeText(plain);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  function download() {
    const blob = new Blob(
      [
        "Kode pemulihan Samsara Membership\n",
        "Setiap kode hanya bisa dipakai sekali. Simpan di tempat aman, jangan di HP ini.\n\n",
        plain,
        "\n",
      ],
      { type: "text/plain;charset=utf-8" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "samsara-kode-pemulihan.txt";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="grid grid-cols-2 gap-x-6 gap-y-2 border border-outline-variant bg-white px-5 py-4 font-mono text-[15px] tracking-wider">
        {codes.map((code) => <li key={code}>{code}</li>)}
      </ul>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={copy} className="btn btn-outline md:!w-auto md:px-6">
          {copied ? "Tersalin" : "Salin semua"}
        </button>
        <button type="button" onClick={download} className="btn btn-outline md:!w-auto md:px-6">Unduh .txt</button>
      </div>
      <p className="text-sm text-on-surface-variant">
        Simpan di password manager atau cetak. Jangan disimpan di HP yang sama dengan aplikasi authenticator —
        kalau HP hilang, keduanya ikut hilang.
      </p>
    </div>
  );
}
