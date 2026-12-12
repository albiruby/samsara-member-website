"use client";

import QRCode from "qrcode";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { QR_STEP_SECONDS, currentStep, fromB64url, qrToken } from "@/lib/qr";
import { logout } from "../../masuk/actions";
import { ensureQrDevice } from "./qr-actions";

const KEY = "samsara.qr.v1";
type Stored = { deviceId: string; secret: string };

const CHANGED = "samsara-qr-changed";

function parseStored(raw: string | null): Stored | null {
  try {
    const v = JSON.parse(raw ?? "null");
    return v && typeof v.deviceId === "string" && typeof v.secret === "string" ? v : null;
  } catch { return null; }
}

function writeStored(v: Stored | null) {
  if (v) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY);
  window.dispatchEvent(new Event(CHANGED));
}

// Perangkat QR yang tersimpan di HP ini (null saat render di server).
function useStored(): Stored | null {
  const raw = useSyncExternalStore(
    (cb) => {
      window.addEventListener("storage", cb);
      window.addEventListener(CHANGED, cb);
      return () => { window.removeEventListener("storage", cb); window.removeEventListener(CHANGED, cb); };
    },
    () => localStorage.getItem(KEY),
    () => null,
  );
  return useMemo(() => parseStored(raw), [raw]);
}

// Satu permintaan per halaman, walau efek dijalankan dua kali (React dev), supaya tidak ada perangkat yatim.
let pending: { key: string | null; p: ReturnType<typeof ensureQrDevice> } | null = null;
function ensureOnce(existing: string | null) {
  if (!pending || pending.key !== existing) {
    const p = ensureQrDevice(existing);
    pending = { key: existing, p };
    // Dilepas setelah selesai: login berikutnya (member lain di HP yang sama) meminta ulang.
    p.finally(() => { if (pending?.p === p) pending = null; }).catch(() => {});
  }
  return pending.p;
}

const clock = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Asia/Jakarta" });

// QR berganti tiap 30 detik, dibuat di HP dari secret perangkat (tetap jalan walau sinyal putus).
// Jam berdetik dan garis waktu menandakan QR hidup, bukan tangkapan layar.
export function MemberQr() {
  const device = useStored();
  const [error, setError] = useState<string | null>(null);
  const [svg, setSvg] = useState("");
  const [code, setCode] = useState("");
  const [now, setNow] = useState<number | null>(null);
  const step = useRef(-1);

  // Dari tombol "Tampilkan QR member": kartu baru ada setelah data dimuat, jadi gulir manual.
  useEffect(() => {
    if (location.hash === "#kartu") document.getElementById("kartu")?.scrollIntoView({ block: "start" });
  }, []);

  useEffect(() => {
    let alive = true;
    const stored = parseStored(localStorage.getItem(KEY));
    ensureOnce(stored?.deviceId ?? null).then((r) => {
      if (!alive) return;
      if ("error" in r) { if (!stored) setError(r.error); return; }
      if (r.secret) {
        step.current = -1;
        writeStored({ deviceId: r.deviceId, secret: r.secret });
      }
    }).catch(() => { if (alive && !stored) setError("QR butuh koneksi internet saat pertama kali dibuka."); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!device) return;
    const secret = fromB64url(device.secret);
    const tick = async () => {
      const t = Date.now();
      setNow(t);
      const s = currentStep(t);
      if (s === step.current) return;
      step.current = s;
      const tok = await qrToken(secret, device.deviceId, s);
      setSvg(await QRCode.toString(tok.payload, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#1b1a17", light: "#ffffff" } }));
      setCode(tok.code);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [device]);

  const left = now === null ? QR_STEP_SECONDS : QR_STEP_SECONDS - (Math.floor(now / 1000) % QR_STEP_SECONDS);

  if (error) return <p role="alert" className="mt-6 text-sm text-error">{error}</p>;

  return (
    <div className="mt-6 flex flex-col items-center gap-3" aria-live="off">
      <div className="relative size-[208px] border border-outline-variant bg-white p-3">
        {svg
          ? <div role="img" aria-label="QR member untuk discan staff" className="size-full [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} />
          : <div className="size-full animate-pulse bg-surface-container" aria-busy="true" />}
      </div>
      <div className="h-[3px] w-[208px] bg-outline-variant" aria-hidden="true">
        <div className="h-full bg-terracotta transition-[width] duration-1000 ease-linear" style={{ width: `${(left / QR_STEP_SECONDS) * 100}%` }} />
      </div>
      <p className="label tabular-nums">
        {now === null ? " " : `${clock.format(now)} WIB · berganti ${left} dtk`}
      </p>
      {code && (
        <p className="text-[13px] text-on-surface-variant">
          Kamera staff bermasalah? Kode: <b className="whitespace-nowrap font-mono text-[15px] tracking-[.12em] text-on-surface">{code.slice(0, 3)} {code.slice(3)}</b>
        </p>
      )}
    </div>
  );
}

// Keluar sekaligus mencabut QR di HP ini, supaya orang lain yang memakai HP yang sama tidak bisa memakainya.
export function LogoutButton() {
  const device = useStored()?.deviceId ?? "";
  return (
    <form action={logout} className="home-actions" onSubmit={() => localStorage.removeItem(KEY)}>
      <input type="hidden" name="device" value={device} />
      <button className="btn btn-outline">Keluar</button>
    </form>
  );
}
