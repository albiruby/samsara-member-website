"use client";

import { useRef, useState } from "react";

const VIEW_W = 320; // lebar area potong di layar (px)
const MAX_ZOOM = 4;

type Pt = { x: number; y: number };

// Pemotong gambar persegi panjang dengan rasio tetap: geser, cubit, atau pakai slider untuk memperbesar.
// Hasilnya JPEG berukuran outW x (outW / aspect).
export function ImageCropper({ src, aspect, outW, title, hint, onCancel, onDone }: {
  src: string; aspect: number; outW: number; title: string; hint: string;
  onCancel: () => void; onDone: (blob: Blob) => void;
}) {
  const VW = VIEW_W, VH = Math.round(VIEW_W / aspect), outH = Math.round(outW / aspect);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState<Pt>({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  const pointers = useRef(new Map<number, Pt>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);

  const base = nat ? Math.max(VW / nat.w, VH / nat.h) : 1; // skala agar gambar menutup seluruh bingkai
  const clampPos = (p: Pt, z: number): Pt => {
    if (!nat) return p;
    const s = base * z;
    const mx = Math.max(0, (nat.w * s - VW) / 2), my = Math.max(0, (nat.h * s - VH) / 2);
    return { x: Math.min(mx, Math.max(-mx, p.x)), y: Math.min(my, Math.max(-my, p.y)) };
  };
  const zoomTo = (z: number) => {
    const nz = Math.min(MAX_ZOOM, Math.max(1, z));
    setZoom(nz);
    setPos((p) => clampPos(p, nz));
  };
  const panBy = (dx: number, dy: number) => setPos((p) => clampPos({ x: p.x + dx, y: p.y + dy }, zoom));

  const down = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom };
    }
  };
  const move = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      zoomTo(pinch.current.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.dist));
    } else if (pointers.current.size === 1) {
      panBy(e.clientX - prev.x, e.clientY - prev.y);
    }
  };
  const up = (e: React.PointerEvent) => { pointers.current.delete(e.pointerId); pinch.current = null; };

  const key = (e: React.KeyboardEvent) => {
    const step = 12;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) { e.preventDefault(); panBy(...moves[e.key]); }
    else if (e.key === "+" || e.key === "=") { e.preventDefault(); zoomTo(zoom + 0.2); }
    else if (e.key === "-") { e.preventDefault(); zoomTo(zoom - 0.2); }
  };

  const confirm = () => {
    if (!img.current || !nat) return;
    setBusy(true);
    const s = base * zoom, sw = VW / s, sh = VH / s;
    const cx = nat.w / 2 - pos.x / s, cy = nat.h / 2 - pos.y / s;
    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, outW, outH);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img.current, cx - sw / 2, cy - sh / 2, sw, sh, 0, 0, outW, outH);
    canvas.toBlob((b) => { setBusy(false); if (b) onDone(b); else setFailed(true); }, "image/jpeg", 0.9);
  };

  const s = base * zoom;
  return (
    <dialog
      ref={(el) => { if (el && !el.open) el.showModal(); }}
      aria-labelledby="crop-title"
      onClose={onCancel}
      onClick={(e) => { if (e.target === e.currentTarget) onCancel(); }}
      className="m-auto w-[min(92vw,380px)] border-0 bg-surface p-0 text-on-surface backdrop:bg-black/60"
    >
      <div className="flex flex-col gap-5 p-5">
        <div>
          <h2 id="crop-title" className="section-title">{title}</h2>
          <p className="mt-1 text-sm text-on-surface-variant">{hint}</p>
        </div>

        {failed ? (
          <p role="alert" className="alert">Gambar ini tidak bisa dibuka. Coba pilih gambar lain (JPG, PNG, atau WEBP).</p>
        ) : (
          <div
            tabIndex={0} role="group" aria-label="Area potong gambar. Panah untuk menggeser, plus dan minus untuk memperbesar."
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}
            style={{ width: VW, height: VH }}
            className="relative mx-auto touch-none select-none overflow-hidden bg-charcoal outline-offset-4 focus-visible:outline-2 focus-visible:outline-primary"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- pratinjau lokal (blob), bukan gambar situs */}
            <img
              ref={img} src={src} alt="" draggable={false}
              onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
              onError={() => setFailed(true)}
              style={nat ? { width: nat.w * s, height: nat.h * s, transform: `translate(-50%, -50%) translate(${pos.x}px, ${pos.y}px)` } : { opacity: 0 }}
              className="pointer-events-none absolute left-1/2 top-1/2 max-w-none cursor-grab"
            />
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 ring-2 ring-inset ring-white/90" />
            {!nat && <p className="absolute inset-0 grid place-items-center text-sm text-white/80" aria-busy="true">Memuat gambar…</p>}
          </div>
        )}

        {!failed && (
          <div className="flex items-center gap-3">
            <button type="button" aria-label="Perkecil" onClick={() => zoomTo(zoom - 0.25)} className="grid size-11 shrink-0 place-items-center border border-outline-variant text-xl">−</button>
            <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={zoom} onChange={(e) => zoomTo(Number(e.target.value))}
              aria-label="Perbesar gambar" className="h-11 min-w-0 flex-1 accent-[var(--primary)]" />
            <button type="button" aria-label="Perbesar" onClick={() => zoomTo(zoom + 0.25)} className="grid size-11 shrink-0 place-items-center border border-outline-variant text-xl">+</button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <button type="button" className="btn btn-outline" onClick={onCancel}>Batal</button>
          <button type="button" className="btn btn-dark" disabled={!nat || failed || busy} onClick={confirm}>{busy ? "Memproses..." : "Pakai gambar"}</button>
        </div>
      </div>
    </dialog>
  );
}
