"use client";

import { useState } from "react";

/** Isian satu akun uji: nama input di form -> nilainya. */
export type DevFillAccount = { label: string; values: Record<string, string> };

/**
 * Kotak "Mode development" di dalam form login: tombol yang mengisi form dengan akun uji
 * dari .env.local. Halaman hanya merender komponen ini saat `pnpm dev`.
 * `load` dipakai untuk nilai yang harus dibuat di server saat diklik (kode 2FA).
 */
export function DevFill({ accounts = [], load }: {
  accounts?: DevFillAccount[];
  load?: { label: string; action: () => Promise<Record<string, string>> };
}) {
  const [busy, setBusy] = useState(false);

  function fill(form: HTMLFormElement | null, values: Record<string, string>) {
    if (!form) return;
    for (const [name, value] of Object.entries(values)) {
      const input = form.elements.namedItem(name);
      if (!(input instanceof HTMLInputElement)) continue;
      // Lewat setter bawaan + event input supaya input terkontrol React (mis. OtpInput) ikut berubah.
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border border-dashed border-terracotta px-4 py-3">
      <p className="text-sm text-on-surface-variant">
        <b className="label block text-terracotta-text">Mode development</b>
        Akun uji dari .env.local
      </p>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {accounts.map((a) => (
          <button key={a.label} type="button" className="text-link" onClick={(e) => fill(e.currentTarget.form, a.values)}>
            {a.label}
          </button>
        ))}
        {load && (
          <button type="button" className="text-link" disabled={busy} onClick={async (e) => {
            const form = e.currentTarget.form;
            setBusy(true);
            try { fill(form, await load.action()); } finally { setBusy(false); }
          }}>
            {busy ? "Membuat..." : load.label}
          </button>
        )}
      </div>
    </div>
  );
}
