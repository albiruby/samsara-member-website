"use client";

import { createContext, useCallback, useContext, useEffect, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/app/admin/(panel)/admin-icons";

export type BulkResult = { ok?: number; error?: string; message?: string };
export type BulkAction = (ids: string[]) => Promise<BulkResult>;

type SelectionValue = {
  selecting: boolean;
  selected: Set<string>;
  pending: boolean;
  notice: string | null;
  error: string | null;
  start: () => void;
  stop: () => void;
  toggle: (id: string) => void;
  toggleAll: (ids: string[]) => void;
  remove: () => Promise<void>;
  clearNotice: () => void;
};

const SelectionContext = createContext<SelectionValue | null>(null);

function useSelection() {
  const value = useContext(SelectionContext);
  if (!value) throw new Error("SelectionProvider wajib membungkus komponen seleksi.");
  return value;
}

// Pola pilih ala WhatsApp: tekan "Pilih", centang beberapa baris, lalu hapus
// sekaligus. Dipakai daftar yang mendukung hapus permanen.
export function SelectionProvider({ action, children }: { action: BulkAction; children: ReactNode }) {
  const router = useRouter();
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const start = useCallback(() => {
    setSelecting(true);
    setSelected(new Set());
    setNotice(null);
    setError(null);
  }, []);

  const stop = useCallback(() => {
    setSelecting(false);
    setSelected(new Set());
    setError(null);
  }, []);

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const toggleAll = useCallback((ids: string[]) => {
    setSelected((prev) => (ids.every((id) => prev.has(id)) ? new Set() : new Set(ids)));
  }, []);

  const remove = useCallback(async () => {
    const ids = [...selected];
    if (!ids.length) return;
    startTransition(async () => {
      const result = await action(ids);
      if (result.error) {
        setError(result.error);
        setNotice(null);
        return;
      }
      setSelecting(false);
      setSelected(new Set());
      setError(null);
      setNotice(result.message ?? "Item terpilih dihapus.");
      router.refresh();
    });
  }, [action, selected, router]);

  return (
    <SelectionContext.Provider value={{ selecting, selected, pending, notice, error, start, stop, toggle, toggleAll, remove, clearNotice: () => setNotice(null) }}>
      {children}
    </SelectionContext.Provider>
  );
}

// Bilah atas: "Riwayat + Pilih" saat biasa, berubah jadi bilah gelap berisi
// jumlah terpilih dan tombol hapus saat mode pilih aktif.
export function SelectionToolbar({ title, ids, note }: { title: string; ids: string[]; note?: string }) {
  const { selecting, selected, pending, notice, error, start, stop, toggleAll, remove, clearNotice } = useSelection();
  const [confirming, setConfirming] = useState(false);
  const all = ids.length > 0 && ids.every((id) => selected.has(id));

  useEffect(() => {
    if (!confirming) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !pending) setConfirming(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirming, pending]);

  return (
    <div className="flex flex-col gap-3">
      {!selecting ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="section-title flex items-center gap-2.5">
            {title}
            <span className="rounded-full bg-black/5 px-2.5 py-0.5 text-[12px] font-semibold tabular-nums">{ids.length}</span>
          </h2>
          <button type="button" className="text-link !min-h-9 text-sm" disabled={!ids.length} onClick={() => { clearNotice(); start(); }}>
            Pilih
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--charcoal)] px-2.5 py-2 text-white">
          <button type="button" className="grid size-9 place-items-center rounded-full transition hover:bg-white/10" onClick={stop} aria-label="Selesai memilih">
            <Icon name="tutup" size={18} />
          </button>
          <span className="text-sm font-semibold tabular-nums">{selected.size} dipilih</span>
          <button type="button" className="ml-auto rounded-full px-2 py-1 text-[13px] text-white/85 transition hover:bg-white/10 hover:text-white" onClick={() => toggleAll(ids)}>
            {all ? "Batalkan semua" : "Pilih semua"}
          </button>
          <button type="button" className="grid size-9 place-items-center rounded-full transition hover:bg-white/10 disabled:opacity-40"
            onClick={() => setConfirming(true)} disabled={!selected.size || pending} aria-label="Hapus yang dipilih">
            <Icon name="hapus" size={18} />
          </button>
        </div>
      )}
      {notice && <p role="status" className="border-l-2 border-[#2f5a34] bg-[#f3f8f2] px-3 py-2 text-[13px] font-semibold">{notice}</p>}
      {error && <p role="alert" className="alert">{error}</p>}

      {confirming && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4" role="presentation"
          onMouseDown={(e) => { if (e.target === e.currentTarget && !pending) setConfirming(false); }}>
          <div role="alertdialog" aria-modal="true" aria-labelledby="hapus-terpilih" className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <h3 id="hapus-terpilih" className="text-xl font-semibold">Hapus {selected.size} item?</h3>
            <p className="mt-2 text-sm leading-relaxed text-on-surface-variant">
              {note ?? "Item yang dipilih akan dihapus permanen, termasuk salinannya di inbox member. Tindakan ini tidak bisa dibatalkan."}
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <button type="button" className="btn btn-outline !w-auto px-5" disabled={pending} onClick={() => setConfirming(false)}>Batal</button>
              <button type="button" className="btn !w-auto border-0 bg-[var(--error)] px-5 text-white hover:bg-[#86291f]"
                disabled={pending} onClick={() => { setConfirming(false); void remove(); }}>
                {pending ? "Menghapus..." : "Hapus permanen"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Header tabel yang ikut menyesuaikan jumlah kolom saat mode pilih aktif.
export function SelectionTableHead({ children }: { children: ReactNode }) {
  const { selecting } = useSelection();
  return (
    <thead>
      <tr>
        {selecting && <th className="w-10"><span className="sr-only">Pilih</span></th>}
        {children}
      </tr>
    </thead>
  );
}

// Baris tabel yang bisa dicentang saat mode pilih. Dipakai daftar berbentuk
// tabel (mis. outlet) supaya pola pilih ala WhatsApp tetap konsisten.
export function SelectableTableRow({ id, title, children }: {
  id: string; title: string; children: ReactNode;
}) {
  const { selecting, selected, toggle } = useSelection();
  const on = selected.has(id);
  return (
    <tr data-selecting={selecting ? "true" : undefined}
      className={`${on ? "bg-[#f6f1e6]" : ""} ${selecting ? "[&_a]:pointer-events-none" : ""}`.trim() || undefined}>
      {selecting && (
        <td className="w-10">
          <input type="checkbox" checked={on} onChange={() => toggle(id)}
            aria-label={`${on ? "Batalkan pilihan" : "Pilih"} ${title}`}
            className="size-4 accent-[var(--primary)]" />
        </td>
      )}
      {children}
    </tr>
  );
}

// Satu baris yang bisa dicentang. Saat mode pilih aktif, seluruh area baris
// menjadi tombol pilih dan isi baris dibuat inert supaya tidak ikut terklik.
export function SelectableRow({ id, title, variant = "card", children }: {
  id: string; title: string; variant?: "card" | "flush"; children: ReactNode;
}) {
  const { selecting, selected, toggle } = useSelection();
  const on = selected.has(id);
  const shell = variant === "flush"
    ? `group relative border-t border-outline-variant px-0 py-4 transition-colors first:border-t-0 ${on ? "bg-[#f6f1e6]" : ""}`
    : `group relative rounded-xl border px-4 py-4 transition-colors ${on ? "border-primary bg-[#f6f1e6]" : "border-outline-variant bg-white"}`;
  return (
    <li data-selecting={selecting ? "true" : undefined} className={shell}>
      {selecting && (
        <>
          <button type="button" onClick={() => toggle(id)} aria-pressed={on}
            aria-label={`${on ? "Batalkan pilihan" : "Pilih"} ${title}`}
            className={`absolute inset-0 z-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${variant === "card" ? "rounded-xl" : ""}`} />
          <span aria-hidden="true"
            className={`pointer-events-none absolute top-[18px] z-20 grid size-[22px] place-items-center rounded-full border-2 transition-colors ${variant === "card" ? "left-4" : "left-0"} ${on ? "border-primary bg-primary text-white" : "border-stone-400 bg-white"}`}>
            {on && <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>}
          </span>
        </>
      )}
      <div className={selecting ? "pl-9" : undefined} inert={selecting}>{children}</div>
    </li>
  );
}
