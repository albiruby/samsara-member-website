"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { QrCamera } from "@/components/qr-camera";
import { invitePathFromScan } from "@/lib/invite-link";

const INVALID = "QR atau link ini bukan undangan Samsara. Pastikan kamu memakai QR dari admin outlet.";

// Scan QR undangan langsung di halaman masuk. Yang dibuka hanya token dari
// link, jadi tidak ada pengalihan ke domain lain. Kalau kamera tidak bisa
// dipakai, link undangan masih bisa ditempel di bawah.
export function InviteScan({ autoOpen = false, compact = false }: { autoOpen?: boolean; compact?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [open, setOpen] = useState(autoOpen);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  }, [open]);

  const close = () => { setError(null); setOpen(false); };

  const go = (text: string) => {
    const path = invitePathFromScan(text);
    if (!path) {
      setError(INVALID);
      setAttempt((n) => n + 1); // kamera mulai memindai lagi
      return;
    }
    dialog.current?.close();
    setOpen(false);
    router.push(path);
  };

  const onPaste = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    go(String(new FormData(e.currentTarget).get("link") ?? ""));
  };

  return (
    <div className={compact ? "flex flex-col" : "flex flex-col gap-2 py-3.5"}>
      {!compact && <p className="samsara-mono-label text-brass">Baru dapat undangan?</p>}
      {!compact && <p className="text-muted">Scan QR undangan langsung di sini, tanpa aplikasi kamera lain.</p>}
      <button type="button" className="btn btn-outline" onClick={() => { setError(null); setOpen(true); }}>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" />
          <circle cx="12" cy="13" r="3.2" />
        </svg>
        Scan QR undangan
      </button>

      <dialog
        ref={dialog}
        aria-labelledby="scan-title"
        onClose={() => setOpen(false)}
        onClick={(e) => { if (e.target === e.currentTarget) close(); }}
        className="m-auto w-[min(94vw,420px)] border-0 bg-surface p-0 text-on-surface backdrop:bg-black/70"
      >
        <div className="flex flex-col gap-4 p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="label label-accent">Undangan</p>
              <h2 id="scan-title" className="section-title">Scan QR undangan</h2>
              <p className="mt-1 text-sm leading-relaxed text-on-surface-variant">
                Arahkan kamera ke QR dari admin outlet. Undangan langsung terbuka di halaman ini.
              </p>
            </div>
            <button type="button" aria-label="Tutup" onClick={close}
              className="grid size-11 shrink-0 place-items-center border border-outline-variant text-xl leading-none">
              ×
            </button>
          </div>

          <QrCamera key={attempt} active={open} onRead={go} label="Kamera scan QR undangan"
            hint="Kamu juga bisa menempel link undangan di bawah." />

          {error && <p role="alert" className="alert">{error}</p>}

          <form onSubmit={onPaste} className="flex flex-col gap-3">
            <label className="field">
              <span className="label">Atau tempel link undangan</span>
              <input name="link" className="field-input font-mono text-[13px]" inputMode="url"
                autoComplete="off" placeholder="https://…/u/…" />
            </label>
            <button type="submit" className="btn btn-outline">Buka undangan</button>
          </form>
        </div>
      </dialog>
    </div>
  );
}
