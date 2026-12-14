"use client";

import { useEffect, useRef, useState } from "react";
import type { PairingLink } from "@/lib/scan-pairing";
import type { StartPairingResult } from "./pairing-actions";

const fmtTime = (iso: string) =>
  new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(new Date(iso));

// Dialog di desktop: menampilkan QR pairing untuk HP. HP hanya mengirim isi
// QR member; lookup dan klaim tetap dijalankan sesi admin di halaman ini.
export function PairingDialog({ open, start, poll, stop, onClose, onPayload }: {
  open: boolean;
  start: () => Promise<StartPairingResult>;
  poll: (id: string) => Promise<{ payload?: string }>;
  stop: (id: string) => Promise<void>;
  onClose: () => void;
  onPayload: (text: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pairing, setPairing] = useState<PairingLink | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [attempt, setAttempt] = useState(0);
  const payload = useRef(onPayload);
  const close = useRef(onClose);
  useEffect(() => { payload.current = onPayload; }, [onPayload]);
  useEffect(() => { close.current = onClose; }, [onClose]);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  }, [open]);

  // Buat pairing saat dialog dibuka (atau setelah "Buat QR baru").
  useEffect(() => {
    if (!open || pairing) return;
    let stopped = false;
    start().then((r) => {
      if (stopped) return;
      if (r.pairing) { setPairing(r.pairing); setError(null); }
      else setError(r.error ?? "QR belum bisa dibuat. Coba lagi.");
    }).catch(() => {
      if (!stopped) setError("QR belum bisa dibuat. Coba lagi.");
    });
    return () => { stopped = true; };
  }, [open, pairing, attempt, start]);

  // Ambil hasil scan dari HP tiap 2 detik selama dialog terbuka.
  useEffect(() => {
    if (!open || !pairing) return;
    let stopped = false;
    let running = false;
    const tick = async () => {
      if (running || stopped) return;
      running = true;
      try {
        const r = await poll(pairing.id);
        if (!stopped && r.payload) {
          void stop(pairing.id);
          payload.current(r.payload);
          close.current();
        }
      } catch {
        // Koneksi terputus sesaat; percobaan berikutnya menyusul.
      } finally {
        running = false;
      }
    };
    const timer = window.setInterval(tick, 2000);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [open, pairing, poll, stop]);

  // Hitung sisa waktu pairing; jam berdetak tiap detik selama dialog hidup.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const left = pairing ? Math.max(0, Math.ceil((Date.parse(pairing.expiresAt) - now) / 1000)) : 0;
  const waiting = open && !pairing && !error;

  const end = () => {
    const id = pairing?.id;
    setPairing(null);
    setError(null);
    setCopied(false);
    if (id) void stop(id);
    close.current();
  };

  const regenerate = () => {
    const id = pairing?.id;
    setPairing(null);
    setError(null);
    setCopied(false);
    setAttempt((n) => n + 1);
    if (id) void stop(id);
  };

  const copyLink = async () => {
    if (!pairing) return;
    try {
      await navigator.clipboard.writeText(pairing.url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setError("Link belum bisa disalin. Salin manual dari kotak di bawah.");
    }
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby="pairing-title"
      onCancel={(e) => { e.preventDefault(); end(); }}
      onClick={(e) => { if (e.target === e.currentTarget) end(); }}
      className="m-auto w-[min(94vw,460px)] border-0 bg-surface p-0 text-on-surface backdrop:bg-black/70"
    >
      <div className="flex flex-col gap-4 p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="label label-accent">Kamera HP</p>
            <h2 id="pairing-title" className="section-title">Scan pakai HP</h2>
            <p className="mt-1 text-sm leading-relaxed text-on-surface-variant">
              Buka kamera HP dan scan QR di bawah. HP hanya menjadi kamera; klaim dan check-in
              tetap diproses di akun ini pada layar desktop.
            </p>
          </div>
          <button type="button" aria-label="Tutup" onClick={end}
            className="grid size-11 shrink-0 place-items-center border border-outline-variant text-xl leading-none">
            ×
          </button>
        </div>

        {pairing ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- QR dibuat di server */}
            <img src={pairing.qr} alt="QR untuk menghubungkan kamera HP" width={240} height={240}
              className="mx-auto size-[240px] border border-outline-variant bg-white p-2" />
            <p className="text-center text-sm text-on-surface-variant" aria-live="polite">
              {left > 0
                ? `Berlaku sampai ${fmtTime(pairing.expiresAt)} WIB · sisa ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`
                : "QR sudah kedaluwarsa. Buat QR baru."}
            </p>
            <div className="flex flex-col gap-2 border border-outline-variant bg-white p-3">
              <span className="label">Atau buka link ini di HP</span>
              <p className="break-all font-mono text-[12px] leading-relaxed">{pairing.url}</p>
              <button type="button" className="btn btn-outline" onClick={copyLink}>
                {copied ? "Tersalin" : "Salin link"}
              </button>
            </div>
            {copied && <p role="status" className="label">Link tersalin.</p>}
          </>
        ) : (
          <div className="grid h-[240px] place-items-center border border-outline-variant bg-white">
            <p className="label" aria-live="polite">{waiting ? "Menyiapkan QR…" : "QR belum siap"}</p>
          </div>
        )}

        {error && <p role="alert" className="alert">{error}</p>}

        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-outline" onClick={regenerate} disabled={waiting}>Buat QR baru</button>
          <button type="button" className="btn btn-dark" onClick={end}>Tutup</button>
        </div>
      </div>
    </dialog>
  );
}
