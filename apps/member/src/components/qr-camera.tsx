"use client";

import jsQR from "jsqr";
import { useEffect, useRef, useState } from "react";

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };
declare global {
  interface Window { BarcodeDetector?: new (o: { formats: string[] }) => Detector }
}

// Kamera belakang yang terus membaca QR selama `active`. BarcodeDetector bawaan
// browser dipakai bila ada (Chrome Android); selain itu jsQR di canvas (iPhone,
// Firefox). `hint` melanjutkan pesan masalah dengan jalan lain yang tersedia di
// halaman pemanggil (kode manual di admin, tempel link di halaman masuk).
export function QrCamera({ active, onRead, label, hint }: {
  active: boolean;
  onRead: (text: string) => void;
  label: string;
  hint?: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const read = useRef(onRead);
  useEffect(() => { read.current = onRead; }, [onRead]);

  useEffect(() => {
    if (!active) return;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const native = window.BarcodeDetector ? new window.BarcodeDetector({ formats: ["qr_code"] }) : null;
    const tail = hint ? ` ${hint}` : "";

    const scan = async () => {
      const v = video.current;
      if (stopped || !v) return;
      if (v.readyState >= 2 && v.videoWidth) {
        let text: string | undefined;
        if (native) {
          text = (await native.detect(v).catch(() => []))[0]?.rawValue;
        } else if (ctx) {
          // Cukup 640 px di sisi terpanjang supaya ringan di HP lama.
          const scale = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
          canvas.width = Math.round(v.videoWidth * scale);
          canvas.height = Math.round(v.videoHeight * scale);
          ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
          text = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" })?.data;
        }
        if (text && !stopped) { read.current(text); return; }
      }
      timer = setTimeout(scan, 180);
    };

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setProblem(`Browser ini tidak bisa membuka kamera.${tail}`); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (stopped) { stream.getTracks().forEach((t) => t.stop()); return; }
        setProblem(null);
        const v = video.current!;
        v.srcObject = stream;
        await v.play().catch(() => {});
        scan();
      } catch (e) {
        const name = (e as DOMException)?.name;
        setProblem(name === "NotAllowedError"
          ? `Izin kamera ditolak. Izinkan kamera untuk situs ini di pengaturan browser, lalu coba lagi.${tail}`
          : `Kamera tidak bisa dibuka.${tail}`);
      }
    })();

    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [active, hint]);

  return (
    <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-charcoal md:aspect-[4/3]">
      <video ref={video} muted playsInline className="size-full object-cover" aria-label={label} />
      {/* Bingkai bidik */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-[14%] border-2 border-white/80 md:inset-x-[24%] md:inset-y-[12%]" />
      {problem && (
        <p role="alert" className="absolute inset-x-0 bottom-0 bg-charcoal/90 p-4 text-sm leading-relaxed text-white">{problem}</p>
      )}
    </div>
  );
}
